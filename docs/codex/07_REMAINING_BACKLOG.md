# Remaining Backlog

| Priority / class                 | Owner                                             | Business impact and acceptance                                                                                                     |
| -------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| P0 confirmed verification defect | security-guards.test.ts and db/client.server mock | Resolve 15 unhandled rejections. Full UTF-8 suite exits zero with no skips or unhandled errors.                                    |
| P1 unverified concurrency        | cms-events-pg tests and acceptance INT10          | Correlate test notifications across parallel clients. Verify one local event and exact remote event, reconnect and clean shutdown. |
| P1 evidence gap                  | acceptance matrix and browser harness             | Reconcile original IDs by behavior. Test portal isolation and a project-to-invoice workflow through UI with persistent reload.     |
| P1 external approval             | esign adapter and contracts UI                    | Owner approves template, signatory, retention and isolated provider acceptance before activation.                                  |
| P2 missing verification          | internal-ai functions and workspaces              | Exercise allowed and denied roles, redaction, suggestion approval and usage accounting.                                            |
| P2 formatting                    | historical resume checkpoint                      | Review existing formatting separately.                                                                                             |

The stability gate passed. Prioritize direct private-document and session lifecycle tests, linked browser journeys, controlled SSE reconnect, outstanding AI automation and isolated signing readiness.
