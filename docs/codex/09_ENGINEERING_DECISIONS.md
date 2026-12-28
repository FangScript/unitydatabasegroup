# Engineering Decisions

Reuse existing CMS and operational owners. PostgreSQL provides durable shared state and LISTEN/NOTIFY allows independent instances to invalidate views. Application session and tenant checks belong at server boundaries. A local fallback permits assistant workflows without paid calls. Separate signed document archives preserve evidence. Additive migrations preserve deployed schema history. Historical test totals and browser screenshots must retain their provenance.

Vitest workers have separate notification channels. Production instances share the existing channel. Finance PDF access reuses finance:read and persisted invoice totals.
