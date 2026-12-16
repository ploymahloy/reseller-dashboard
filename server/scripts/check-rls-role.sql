SELECT current_user AS role, rolsuper, rolcreaterole, rolbypassrls
FROM pg_roles
WHERE rolname = current_user;
