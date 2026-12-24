# Save format

The format id, the browser storage keys and the `@lets-fm/*` package names still say `lets-fm`, from before the game was renamed Set Piece. They are identifiers, not branding. Changing them would break every save already written, so leave them alone.

A save is one JSON file that the player owns. The same format is used for the browser copy and for downloaded backups. The code is `packages/engine/src/save.ts`.

```jsonc
{
  "format": "lets-fm-save",
  "version": 1,                         // changes to the SHAPE of the data only, never per release
  "savedAt": "2026-03-04T05:06:07.000Z",
  "summary": { "manager": "...", "club": "...", "year": 3, "week": 12, "tier": 2, "phase": "season" },
  "settings": { ... },                  // how the player likes to play
  "checksum": "fnv32x2:8b9e45118d9b6a52", // of the season exactly as written. Detects damage, not tampering
  "season": { ... }                     // the whole career
}
```

The summary comes first so a person can tell files apart in a text editor.

## What the game promises

1. A save from any older version opens in a newer one. Always.
2. A save from a newer version is refused with a clear message. It is never half-loaded.
3. A damaged file is refused with reasons, and the career already open is left alone.
4. Unknown fields are kept, so a file passes through a version that does not know about them.
5. A file edited by hand loads with a warning if it still passes validation.

## Changing the saved data

If you add, rename, remove or reinterpret anything in `SeasonState` (or anything inside it), saves already in the wild need to keep working. In order:

1. Add one migration to the end of `MIGRATIONS` in `save.ts`. Index `n` upgrades version `n` to `n + 1`. Fill new fields with the value that means "nothing has happened yet".
2. Bump `SAVE_VERSION` by one. The module throws on load if the migration list and the version disagree.
3. Update `validateSeason` for the new shape.
4. Write a new frozen fixture for the new version (see below) and a test that it opens and plays on.
5. Never edit a migration that has shipped. Never delete or regenerate a fixture.

Adding an optional field that the code treats as "absent means default" needs no migration, and nothing to do here.

## Fixtures

`packages/engine/test/fixtures/` holds real saves, gzipped, written once by an earlier build:

- `save-v0-legacy.json.gz`: the bare, unversioned career the game kept in the browser before files existed, from before transfers.
- `save-v1-midseason.json.gz` and `save-v1-offseason.json.gz`: version 1.

`save.test.ts` opens each one, checks the checksum matches, and plays it forward. If one of those tests fails, you changed the data shape without a migration. Fix the migration, not the fixture.

## Checksum

`checksumOf` is two 32-bit FNV-1a passes with different offsets, written as 16 hex digits after `fnv32x2:`. The values are pinned in the tests, because changing the algorithm would make every checksum already written stop matching. It is for catching truncation and accidents. It is not a security feature, and nothing in the game depends on a save being unmodified.
