# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in BotTimer, **please do not open a public GitHub Issue**.

Report it privately by email:

**akimasa.dev.ai@gmail.com**

Please include:
- A description of the vulnerability
- Steps to reproduce
- Potential impact

As this is an individual project, a response may take a few days. I will do my best to address confirmed vulnerabilities promptly and keep you informed of progress.

## Scope

BotTimer communicates only with the official SwitchBot API (`api.switch-bot.com`) over HTTPS.  
Version 1.0.0 also contacts the Expo update service (`u.expo.dev`) at launch to check for app updates; no SwitchBot credentials are sent there.  
From version 1.1.0 this is removed. The Android version instead reads a small version file from the project's GitHub Pages site at launch.  
It does not use analytics SDKs, and the developer does not receive any personal data through the app.

## Non-Security Support

For general questions, bug reports, and feature requests, please use:

- [GitHub Issues](https://github.com/nnakimasa/BotTimer/issues)
- [Support page](https://nnakimasa.github.io/bottimer-privacy/support.html)
