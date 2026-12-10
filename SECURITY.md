# Security policy

## Supported version

The deployed `main` branch is the supported build. There are no versioned releases or long-term branches.

## Reporting

If the repository offers **Security → Report a vulnerability**, use that private form. Otherwise contact the maintainer through the private route listed on the repository profile. Do not open a public issue for a suspected vulnerability, and never include credentials, personal data or sensitive logs.

Include the affected commit, browser and platform, a short impact statement, reproduction steps, and any console output with sensitive values removed.

## Scope notes

This is a static, same-origin browser game. It has no server component, accounts, cookies, telemetry, analytics or network requests after load. Three.js is vendored in `vendor/`; its licence and version are recorded there. Realistic risks are limited to dependency compromise, unsafe injection through user-controlled text, and hosting misconfiguration. All in-game prose is generated locally from fixed templates and seeded data; there is no external AI or data service.

If you fork the project, keep the Content-Security-Policy tight, avoid adding third-party scripts, and review the Pages staging step before publishing.
