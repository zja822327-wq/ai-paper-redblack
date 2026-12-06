#!/bin/bash
# Netlify runs this before each build: exit 0 = skip the build, exit 1 = build.
# Only rebuild when the submission function changes, not on every data commit from the bot.
if [ -z "$CACHED_COMMIT_REF" ] || [ "$CACHED_COMMIT_REF" = "$COMMIT_REF" ]; then exit 1; fi
git diff --quiet "$CACHED_COMMIT_REF" "$COMMIT_REF" -- netlify netlify.toml
