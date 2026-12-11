#!/bin/sh
# Runs once, when the Postgres data directory is first created (docker-entrypoint-initdb.d).
# Creates the database and the two roles the system uses (design §5.2):
#   devengine_owner  owns the schema; used only to run migrations
#   devengine_app    used by the API and worker; no superuser, no BYPASSRLS, no DDL
# Passwords come from the environment. The defaults are for local development only.
set -eu

OWNER_PW="${DEVENGINE_OWNER_PASSWORD:-owner_local}"
APP_PW="${DEVENGINE_APP_PASSWORD:-app_local}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
create role devengine_owner login createdb password '${OWNER_PW}';
create role devengine_app login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password '${APP_PW}';
create database devengine owner devengine_owner;
revoke all on database devengine from public;
grant connect, temporary on database devengine to devengine_app;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname devengine <<SQL
alter schema public owner to devengine_owner;
revoke all on schema public from public;
grant usage on schema public to devengine_app;
create extension if not exists pg_stat_statements;
SQL
