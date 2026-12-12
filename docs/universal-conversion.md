# Universal 3MF worker (single printer)

This feature replaces only the production conversion engine with the native
Universal Converter v0.3.0, pinned to commit 9453526d0b1496d29138de02d6834153e292e64d.
The image builds the CLI for Alpine/musl. The existing ad5x-worker service,
AD5X_AUTOCONVERT flag, database model and internal network names stay unchanged
for compatibility. No new database migration is required.

## Reference

Create `DATA_ROOT/converter/references/default.3mf` (DATA_ROOT defaults to ./data)
from a trusted local OrcaSlicer project for the current printer, with the desired
nozzle and at least one filament. Make it readable by container UID 1001.
The directory is mounted read-only. Do not commit personal references or
credentials. Only trusted administrators should replace this file.

The worker preserves originals, uses automatic material fallback, stores the
native audit report and names new downloads according to the actual converted
printer. Existing AD5X artifacts keep their old names. Changing the reference
affects future jobs, not historical conversions. Stop the worker before replacing
the reference, then restart it. Never assume converted projects are ready to print;
inspect the actual filament, process settings and G-code in OrcaSlicer.

## Rollout

Test the feature branch against an isolated staging stack before production.
Use the existing production/build/AD5X/staging Compose overlays and a separate
DATA_ROOT and credentials, as described in docs/ad5x-conversion.md.
Keep a copy of the previous worker image and Compose files for rollback.
Rebuild and recreate only the worker for the engine change; rebuild/redeploy the
app to get generic labels and target-aware download names. No new migration
or database reset is needed. Do not run down -v or remove the uploads directory.

The standalone adapter's old Python-engine mode is retained for legacy tests;
the production worker always supplies --reference and runs the native CLI.
