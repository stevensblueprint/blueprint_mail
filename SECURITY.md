# Security policy

## Reporting a vulnerability

Email **hello@sitblueprint.com** with "Security" in the subject line.

Please don't report vulnerabilities in public GitHub issues, pull requests or discussions. A public report shows everyone how to exploit the problem before it's fixed.

Include:

- What's affected: the page, API route or file, and the commit or date you tested.
- Steps to reproduce, and what you expected to happen instead.
- What an attacker could do with it.

Leave access tokens, webhook URLs, real email contents and other people's personal data out of your report. Use fictional values when you need an example.

Test against a local copy (see "Run it locally" in [README.md](README.md)). Don't read other people's mail or send email through the production site to demonstrate a problem.

## What to expect

Stevens Blueprint is run by student volunteers, so replies can take a while, especially during exams and breaks. A maintainer will confirm they've received your report, may ask follow-up questions, and will let you know when a fix is out. Please give us a reasonable amount of time to fix the problem before you discuss it publicly.

## Scope

This policy covers the Blueprint Mail web app in this repository. The mail API and the infrastructure behind it live in [`blueprint_infra_cdk`](https://github.com/stevensblueprint/blueprint_infra_cdk); report problems there to the same address.
