/**
 * FounderOS - CRM Module
 * Handles lead tracking, Kanban pipeline stages, and deal management.
 */

import { saveDB } from './storage.js';

export const PIPELINE_STAGES = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Converted',
  'Lost'
];

/**
 * Adds a new lead to the CRM.
 */
export function addLead(db, { name, company, phone, source, interest, notes }) {
  if (!name || !name.trim()) {
    throw new Error('Lead name is required.');
  }

  const newLead = {
    id: 'lead_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    name: name.trim(),
    company: (company || '').trim(),
    phone: (phone || '').trim(),
    source: (source || '').trim(),
    interest: (interest || '').trim(),
    status: 'New',
    notes: (notes || '').trim(),
    createdAt: Date.now()
  };

  db.leads.push(newLead);
  saveDB(db);
  return newLead;
}

/**
 * Deletes a lead and any associated deal.
 */
export function deleteLead(db, leadId) {
  db.leads = db.leads.filter(l => l.id !== leadId);
  db.deals = db.deals.filter(d => d.leadId !== leadId);
  saveDB(db);
}

/**
 * Updates a lead's general information.
 */
export function updateLead(db, leadId, updates) {
  const lead = db.leads.find(l => l.id === leadId);
  if (lead) {
    if (updates.name !== undefined) lead.name = updates.name.trim();
    if (updates.company !== undefined) lead.company = updates.company.trim();
    if (updates.phone !== undefined) lead.phone = updates.phone.trim();
    if (updates.source !== undefined) lead.source = updates.source.trim();
    if (updates.interest !== undefined) lead.interest = updates.interest.trim();
    if (updates.notes !== undefined) lead.notes = updates.notes.trim();
    saveDB(db);
  }
  return lead;
}

/**
 * Updates a lead's pipeline status and handles Deal creation/removal.
 */
export function updateLeadStatus(db, leadId, newStatus, dealDetails = null) {
  if (!PIPELINE_STAGES.includes(newStatus)) {
    throw new Error(`Invalid status: ${newStatus}`);
  }

  const lead = db.leads.find(l => l.id === leadId);
  if (!lead) return null;

  const oldStatus = lead.status;
  lead.status = newStatus;

  // Handle deals association
  if (newStatus === 'Converted') {
    // Upsert a deal
    let deal = db.deals.find(d => d.leadId === leadId);
    const value = dealDetails ? parseFloat(dealDetails.value) || 0 : 0;
    const serviceType = dealDetails ? (dealDetails.serviceType || '').trim() : 'General Service';
    const paymentStatus = dealDetails ? dealDetails.paymentStatus : 'pending';

    if (deal) {
      deal.value = value;
      deal.serviceType = serviceType;
      deal.paymentStatus = paymentStatus;
      deal.clientName = lead.name;
      deal.company = lead.company;
    } else {
      deal = {
        id: 'deal_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
        leadId: leadId,
        clientName: lead.name,
        company: lead.company,
        value: value,
        serviceType: serviceType,
        paymentStatus: paymentStatus,
        createdAt: Date.now()
      };
      db.deals.push(deal);
    }
  } else {
    // If status was Converted and is now changed to something else, remove the deal
    if (oldStatus === 'Converted') {
      db.deals = db.deals.filter(d => d.leadId !== leadId);
    }
  }

  saveDB(db);
  return lead;
}

/**
 * Returns analytical metrics based on database state.
 */
export function getAnalytics(db) {
  const totalTasks = db.tasks.length;
  const completedTasks = db.tasks.filter(t => t.status === 'completed').length;

  // Calculate today's focus time (in minutes)
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  const focusTimeTodaySec = db.sessions.reduce((acc, sess) => {
    // Extract date from session start/end
    const sessDate = new Date(sess.startTime);
    const sessDateStr = `${sessDate.getFullYear()}-${String(sessDate.getMonth() + 1).padStart(2, '0')}-${String(sessDate.getDate()).padStart(2, '0')}`;
    if (sessDateStr === todayStr) {
      return acc + (sess.duration || 0);
    }
    return acc;
  }, 0);
  const focusTimeToday = Math.round(focusTimeTodaySec / 60);

  // CRM Metrics
  const totalLeads = db.leads.length;
  const convertedLeads = db.leads.filter(l => l.status === 'Converted').length;
  const lostLeads = db.leads.filter(l => l.status === 'Lost').length;
  
  // Conversion rate = Converted / (Total - Active) or simple Converted / Total?
  // Let's use Converted / (Converted + Lost) or Converted / Total. Converted / Total is standard and simpler.
  const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

  // Revenue Estimates
  const totalRevenue = db.deals.reduce((acc, d) => acc + (d.value || 0), 0);
  const paidRevenue = db.deals.filter(d => d.paymentStatus === 'paid').reduce((acc, d) => acc + (d.value || 0), 0);
  const partialRevenue = db.deals.filter(d => d.paymentStatus === 'partial').reduce((acc, d) => acc + (d.value || 0), 0);
  const pendingRevenue = db.deals.filter(d => d.paymentStatus === 'pending').reduce((acc, d) => acc + (d.value || 0), 0);

  return {
    totalTasks,
    completedTasks,
    focusTimeToday,
    totalLeads,
    conversionRate,
    revenue: {
      total: totalRevenue,
      paid: paidRevenue,
      partial: partialRevenue,
      pending: pendingRevenue
    }
  };
}
