# CPBGM for iOS

Open CPBGM.xcodeproj on a Mac. The target supports iPhone and iPad on iOS 17 or later. The native app provides a ledger, monthly budgets, and savings goals. It defaults to the currency of the device’s region where supported, with USD as a fallback. Settings offers a searchable list of ISO 4217 currencies with defined minor units. Each currency has independent balances and there is no conversion. Existing iOS entries from the first build remain in the INR ledger. It starts empty and works offline. Web and Android ledger data do not transfer into the iOS app. The current iOS scope excludes Market Watch, admin features, reminders, and exports.

## Before submission

1. Confirm the App Store Connect bundle identifier. The project defaults to `app.ftpms.cpbgm`. Update ReleaseSettings.xcconfig if needed and select the developer team under Signing & Capabilities.
2. Test on iPhone and iPad, including editing, invalid amounts, month boundaries, switching currencies, saving after relaunch, and erasing data. Check JPY, EUR with a comma decimal separator, and KWD for zero, two, and three decimal places. Archive the Release scheme and run Validate App in Xcode Organizer.
3. Publish PRIVACY.md at a public HTTPS URL and enter that URL in App Store Connect. Add a working support URL, screenshots and metadata that describe the native app, and complete privacy and age-rating declarations. Match the declarations to the final signed build.
4. The current icon uses the supplied Citi artwork. Before submission, confirm the rights to distribute it, provide the authorization in App Review Information, and describe the relationship accurately in the listing.
5. If using a build service or sharing the project with the release team, send only this iOS directory. The iOS target does not require the VPS or any server credentials.

For review, describe CPBGM as an offline personal budgeting app with no account and no live services. A reviewer can add a transaction, create a monthly budget, and set a savings goal directly after launch.
