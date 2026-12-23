export const moves: Record<string, string[]> = {
  New: ["Review", "Reject"],
  Reviewed: ["Shortlist", "Reject"],
  "Under Review": ["Shortlist", "Reject"],
  Shortlisted: ["Schedule", "Reject"],
  Scheduled: ["Sync", "Reschedule", "Cancel", "Evaluate"],
  Evaluated: ["Select", "Schedule", "Reject"],
  Selected: ["Draft offer"],
  Draft: ["Submit offer"],
  Reviewing: ["Approve offer", "Return offer"],
  Approved: ["Send offer"],
  Offered: ["Accept", "Decline", "Expire"],
  Accepted: ["Draft agreement"],
  Agreement: ["Prepare signing"],
  Prepared: ["Invite"],
  Sent: ["Verify"],
  Signed: ["Onboard"],
  Onboarding: ["Activate"],
  Active: ["Renewal review", "Offboard"],
};
export const inputs: Record<string, string[]> = {
  Note: ["Comment"],
  Assign: ["Recruiter email"],
  Schedule: ["Start UTC", "Minutes", "Interviewer email"],
  Reschedule: ["Start UTC", "Minutes", "Interviewer email"],
  Evaluate: [
    "Attendance",
    "Skills",
    "Experience",
    "Communication",
    "Technical",
    "Recommendation",
    "Next action",
  ],
  "Draft offer": ["Engagement", "Terms", "Scope", "Expires UTC"],
  Accept: ["Acceptance evidence"],
  Decline: ["Decision evidence"],
  "Return offer": ["Reason"],
  "Draft agreement": ["Template ID", "Values JSON", "Company signature"],
  Onboard: ["Manager", "Start date", "Contract expiry"],
  Activate: ["Orientation complete", "Documents checked"],
  Offboard: ["Access revoked", "Assets returned", "Deliverables received"],
  "Renewal review": ["Review notes", "Review date"],
};
export type Command = {
  id: string;
  revision: number;
  action: string;
  fields: Record<string, string>;
};
