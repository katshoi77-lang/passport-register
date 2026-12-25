# Passport register (team version)
1. Create a project at supabase.com. In **SQL Editor**, paste all of `schema.sql` and run it.
2. In the Authentication settings, turn **off** "Allow new users to sign up".
3. **Authentication > Users > Add user**: create your own account with a strong password.
4. In SQL Editor, make yourself admin: `update profiles set role='admin' where email='you@example.com';`
5. Put your project URL and **anon/publishable** key in `config.js`. Never use the service_role/secret key.
6. Upload these files to GitHub (never the Excel file, never `data.enc`) and turn on GitHub Pages.
7. Log in and import your Excel file (sheet ONLY-ENTRY). Import is offered only while the database is empty.

Roles: **staff** search, view, add and edit. **admin** also deletes, imports, sets roles and reads the activity log. **none** has no access.
Searches, opened records, changes and role changes are logged. Lists show only the last 3 characters of a passport number.
