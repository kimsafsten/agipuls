# Security policy

AgiPuls is a degree project run by one person. There is no on-call service and no bug bounty, but a report of a
vulnerability is welcome and is taken seriously.

## Reporting a vulnerability

Please report it privately, and do not open a public issue or pull request about it.

1. **Preferred:** use GitHub's private reporting. Open the repository's **Security** tab and choose
   **Report a vulnerability**.
2. **Alternative, without a GitHub account:** send an email to agility4evigt@gmail.com.

Include what you found, where (address, endpoint or file), and the steps to reproduce it. A proof of concept helps, but
is not required.

## What to expect

- A reply within a week, usually sooner.
- A fix as soon as it can be made, and a note to you when it is released. The time depends on the severity.
- If you wish, credit for the find once it is fixed.

## Scope

In scope:

- The site at `https://agipuls.se` and its API.
- The code in this repository, including the CI workflow and the deployment files.

Out of scope:

- The server's other sites, the server itself (SSH, firewall) and the accounts of the hosting providers.
- Denial of service, and automated scanning at a volume that disturbs the site.
- Social engineering of the maintainer or of users.
- Reports that only name a missing header or setting with no way to exploit it.
- Weaknesses that are already known. The ones that are open are listed in
  [docs/analysis/security-analysis.md](docs/analysis/security-analysis.md) and need no report.

## Good-faith research

Please use only your own test data, and do not read or change other people's data beyond what is needed to show the
problem. If you follow these rules, no action will be taken against you for the research.
