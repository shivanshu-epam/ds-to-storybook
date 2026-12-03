# Releasing ds-sync

The CLI (npm package `@shivanshu.mathur/ds-sync`, which installs the `ds-sync` command; in `engine/`) and the Claude Code plugin (`engine/claude-plugin`, installed from this repository's marketplace) are released together, under one version.

## Every release

1. Set the same version in `engine/package.json`, `engine/package-lock.json`, `engine/claude-plugin/.claude-plugin/plugin.json` and `plugin/code.js` (the Figma plugin's `PLUGIN_VERSION`).
2. Add a `## <version>` section to `engine/CHANGELOG.md`. The engine tests fail if the versions differ or the changelog has no entry.
3. Check the package, on a clean checkout of the release commit:

   ```bash
   cd engine
   npm ci
   npm publish --dry-run     # runs typecheck and tests (prepublishOnly) and the build (prepack); lists the files
   ```

4. Merge to `main`, then tag the release commit and push the tag:

   ```bash
   git tag v0.4.0
   git push origin v0.4.0
   ```

   The `release` workflow (`.github/workflows/release.yml`) checks that the tag, the package and the plugin have the same version. It then type-checks, tests, builds and publishes to npm with provenance, through npm trusted publishing (no token). A version that is already on npm is not published again.

The plugin needs no separate step: `/plugin marketplace update ds-sync` picks up the new version from `main`.

## The first release (done for 0.3.0)

npm's trusted publishing can only be set up for a package that already exists, so the first version was published by hand, by the package owner:

```bash
npm login                   # the owner's npm account, with two-factor authentication
cd engine
npm ci
npm publish --access public # asks for the one-time code
```

Then, on npmjs.com, the `@shivanshu.mathur/ds-sync` package › Settings › Trusted publishing was set to this repository (`shivanshu-epam/ds-to-storybook`) and the workflow file `release.yml`. Tags publish without a token from then on. A granular access token stored as the repository secret `NPM_TOKEN` also works, and is used when present.

## After a release

- Check that `npx @shivanshu.mathur/ds-sync@<version> --version` prints the version.
- Projects pin the version in their workflow (`DS_SYNC_VERSION` in `.github/workflows/ds-sync.yml`). They upgrade by changing that line, which regenerates their Storybook once with the new engine.
