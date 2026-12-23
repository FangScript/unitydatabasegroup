# CRM Permissions Matrix

| Permission           | Super Admin | Administrator | Lead Manager | Content Editor | Viewer |
| -------------------- | :---------: | :-----------: | :----------: | :------------: | :----: |
| `leads:read`         |      ✓      |       ✓       |      ✓       |       —        |   ✓    |
| `leads:write`        |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `leads:export`       |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:read_all`       |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:assign`         |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:opportunities`  |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:view_values`    |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:convert_client` |      ✓      |       ✓       |      ✓       |       —        |   —    |
| `crm:settings`       |      ✓      |       ✓       |      —       |       —        |   —    |

`Content Editor` and `Viewer` receive zero mutation, value-visibility, export, or client-conversion access. All permissions are enforced server-side inside `src/lib/crm-admin.ts`.
