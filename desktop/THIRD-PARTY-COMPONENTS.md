# Product UI components

Adapted from Transitions.dev free components:
- Tabs sliding: https://transitions.dev/studio.html?lib=tabs-sliding . Position/width measured from selected tab. Red underline instead of pill, existing tab keyboard semantics preserved.
- Menu dropdown: https://transitions.dev/studio.html?lib=menu-dropdown . Origin-aware scale/opacity opening adapted to mounted React portal. Existing Escape/outside/Tab dismissal retained without delayed removal.

License: https://github.com/Jakubantalik/transitions.dev/blob/main/LICENSE . Free transitions may be modified and shipped in product websites/apps, not repackaged as a competing motion library. No dependency added. The project is a product, not a component kit. Full license in TRANSITIONS-LICENSE.txt.


## Java OS-keychain adapter
java-keyring 1.0.4, BSD license, https://github.com/javakeyring/java-keyring . Full copyright/disclaimer in JAVA-KEYRING-LICENSE.txt. Its JNA/DBus/Secret Service dependencies ship through Maven; native OS storage protection depends on packaging, signing and account permissions. See docs/VALIDATION.md for target acceptance limits.
