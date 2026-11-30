## What this changes

<!-- One or two sentences. What behaviour is different after this merges? -->

## Why

<!-- The problem, not the patch. If it fixes an issue, link it. -->

Closes #

## Security impact

This library decides who may read whose data, so please answer these even when
the answer is "none".

- [ ] Does this change any authorization outcome? (a request that used to be
      denied is now allowed, or vice versa)
- [ ] Does this touch `tenantId` handling or the `TenantContext` scope?
- [ ] Does this change how roles, permissions or policy metadata is resolved?
- [ ] Does this add a runtime dependency to the published package?

If you ticked any box, describe the impact and how someone upgrading should
react:

## How it was verified

<!-- Commands you ran and what they showed. Paste real output, not "tests pass". -->

- [ ] `npm test`
- [ ] `npm run lint`
- [ ] `npm run build:nest-tenentify`
- [ ] New or updated tests cover the change
- [ ] Tenant-scope changes are covered in the real-HTTP suite, not only unit tests

## Breaking changes

- [ ] None
- [ ] Yes, described below with a migration note, and the commit carries a
      `BREAKING CHANGE:` footer
