# Original requirements

Closest executable cases below use supplementary IDs in acceptance-50-scenarios.test.ts. A matching case supplies operation-level evidence. Full UI and negative-case coverage must be assessed separately.

| Original | Requirement                               | Closest exercised case                                                                                     |
| -------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| PRJ01    | Create project linked to existing client. | PRJ01                                                                                                      |
| PRJ02    | Assign project manager.                   | PRJ01                                                                                                      |
| PRJ03    | Assign team members.                      | PRJ04                                                                                                      |
| PRJ04    | Create milestones.                        | PRJ05                                                                                                      |
| PRJ05    | Create and assign tasks.                  | PRJ06                                                                                                      |
| PRJ06    | Persist Kanban movement.                  | PRJ07                                                                                                      |
| PRJ07    | Handle concurrent edits.                  | PRJ07                                                                                                      |
| PRJ08    | Record time entries.                      | PRJ08                                                                                                      |
| PRJ09    | Submit deliverable.                       | PRJ10                                                                                                      |
| PRJ10    | Complete and archive project.             | NOT EXECUTED in full                                                                                       |
| FIN01    | Create invoice draft.                     | FIN01                                                                                                      |
| FIN02    | Calculate line items accurately.          | FIN01                                                                                                      |
| FIN03    | Apply configured discounts and taxes.     | FIN01                                                                                                      |
| FIN04    | Generate authorized invoice PDF.          | FIN01                                                                                                      |
| FIN05    | Record partial payment.                   | FIN05                                                                                                      |
| FIN06    | Verify outstanding balance.               | FIN06                                                                                                      |
| FIN07    | Reject overpayment.                       | FIN06                                                                                                      |
| FIN08    | Record project expense.                   | FIN08                                                                                                      |
| FIN09    | Verify currency separation.               | FIN10                                                                                                      |
| FIN10    | Verify approval restrictions.             | FIN03                                                                                                      |
| CPT01    | Client authentication.                    | CPT02                                                                                                      |
| CPT02    | Membership verification.                  | CPT04                                                                                                      |
| CPT03    | Organization-specific project visibility. | CPT05                                                                                                      |
| CPT04    | Internal note isolation.                  | CPT09                                                                                                      |
| CPT05    | Draft invoice isolation.                  | CPT06                                                                                                      |
| CPT06    | Authorized document access.               | HTTP verified: owner 200 with exact PDF bytes; independent signed-in organization empty 404; anonymous 401 |
| CPT07    | Deliverable feedback.                     | CPT07                                                                                                      |
| CPT08    | Ticket creation.                          | CPT08                                                                                                      |
| CPT09    | Session expiration.                       | Portal lifecycle regression                                                                                |
| CPT10    | Logout.                                   | Portal lifecycle regression                                                                                |
| SUP01    | Create ticket.                            | SUP01                                                                                                      |
| SUP02    | Assign employee.                          | SUP02                                                                                                      |
| SUP03    | Add internal note.                        | SUP04                                                                                                      |
| SUP04    | Add customer-visible reply.               | SUP04                                                                                                      |
| SUP05    | Resolve and reopen ticket.                | Browser and PostgreSQL verified: staff Resolved, client reply In Progress with resolved_at cleared         |
| HR01     | Employee profile.                         | HR01                                                                                                       |
| HR02     | Leave request.                            | HR03                                                                                                       |
| HR03     | Leave approval.                           | HR03                                                                                                       |
| HR04     | Attendance persistence.                   | HR02                                                                                                       |
| HR05     | Private employee document handling.       | NOT EXECUTED in full                                                                                       |
| INT01    | Opportunity to project.                   | NOT EXECUTED in full                                                                                       |
| INT02    | Client to active project.                 | INT05                                                                                                      |
| INT03    | Project to invoice.                       | Browser and PostgreSQL verified project/client-linked draft, Sent visibility, and $50 partial payment      |
| INT04    | Portal to deliverable approval.           | CPT07                                                                                                      |
| INT05    | Portal to support resolution.             | INT06                                                                                                      |
| INT06    | Project to employee workload.             | NOT EXECUTED in full                                                                                       |
| INT07    | Invoice to executive reporting.           | INT04                                                                                                      |
| INT08    | Multi-instance CMS synchronization.       | INT10                                                                                                      |
| INT09    | Database transaction recovery.            | NOT EXECUTED in full                                                                                       |
| INT10    | Existing module regression verification.  | NOT EXECUTED in full                                                                                       |
