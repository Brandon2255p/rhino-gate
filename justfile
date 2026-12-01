# Rhino Gate: just commands
#
# The database schema is declarative: edit supabase/schemas, then generate a migration from the difference.
# Never write files in supabase/migrations by hand (CI also builds them on every branch push).

default:
    @just --list

# Install web and worker dependencies
install:
    pnpm install
    cd worker && uv sync

# Run the portal on the stub backend (no database needed)
dev:
    pnpm dev

# Everything CI checks, locally (worker integration tests need RG_TEST_DATABASE_URL)
ci:
    pnpm run ci
    cd worker && uv run ruff check src tests && uv run ruff format --check src tests && uv run pytest -q

# Run the database tests (schemas on PGlite, no Docker)
test-db:
    pnpm test:db

# Run the worker against your local Supabase (reads worker/.env)
worker:
    cd worker && uv run rhino-gate-worker run

# Check the worker's settings: database and GitHub App key
worker-check:
    cd worker && uv run rhino-gate-worker check

# Start the local Supabase stack (needs Docker)
db-start:
    supabase start

# Stop the local Supabase stack
db-stop:
    supabase stop

# Generate a migration from supabase/schemas. `just create-migration add_notes` -> supabase/migrations/<ts>_add_notes.sql
create-migration name:
    supabase db schema declarative sync --name {{ name }} --no-apply

# Rebuild the local database from the migrations (and seed)
db-reset:
    supabase db reset

# Apply pending migrations to the linked Supabase project
db-push:
    supabase db push

# Link this folder to a Supabase project
db-link ref:
    supabase link --project-ref {{ ref }}

# Generate TypeScript types from the local database
gen-types:
    supabase gen types typescript --local > lib/supabase/database.types.ts

# Make someone Rhino Gate staff (after they've signed in once): just make-admin you@example.com
make-admin email:
    psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '\"')" -c "insert into public.admins (profile_id) select id from auth.users where email = '{{ email }}' on conflict do nothing"

# Build the worker image
worker-image:
    docker build -f worker/Dockerfile -t rhino-gate-worker .
