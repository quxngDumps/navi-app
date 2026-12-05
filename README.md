# Navi Safety app builds

Source for the Navi Safety mobile app (Expo, React Native), mirrored for CI builds.
Documentation lives elsewhere and is not part of this repository.

## Build

Actions > **Build Navi Safety** > **Run workflow**, or:

```sh
gh workflow run build-navi-safety.yml
```

It produces an unsigned arm64 IPA and an arm64-v8a release APK as run artifacts (kept 14 days).
Server addresses and API keys come from repository secrets; they are not in this source.

All rights reserved.
