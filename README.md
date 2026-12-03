# FT PMS copy

This separate VPS copy lives at /opt/ft-pms-copy and listens on 127.0.0.1:4786. It uses ft-pms-copy.service and a fresh /var/lib/ft-pms-copy state directory. Its admin route is /tvs-pms-console. Preview it through an SSH tunnel. No public DNS or proxy route was created.

The Android source defaults to package app.ftpms.copy and needs this copy's own HTTPS host when building. No signing keys were copied. The redirect starts blank. Initialize administrator access for this copy before using its settings panel.

# FT PMS

FT PMS is a phone-first web app for entering expenses and income in a selected currency, setting a monthly budget, and tracking savings goals. The user workspace starts with explicitly labeled sample data. **Start tracking** opens an empty personal ledger. Saving a first real entry, budget, or goal also starts a personal ledger.

## Local preview

Run the app with Node.js 22 or later. There are no npm packages to install.

```powershell
npm start
```

- App at `http://127.0.0.1:4785/`
- Admin panel at `http://127.0.0.1:4785/tvs-pms-console`
- Privacy policy at `http://127.0.0.1:4785/privacy`

Create the administrator password once from the same project directory. Keep the generated password in a password manager.

```powershell
npm run setup:admin
```

The administrator can publish a dashboard announcement, set the privacy contact email, and enable or disable Market Watch. The server keeps the password hash and app settings in the local `.data` directory by default. User entries, budgets, goals and preferences are stored in the user’s browser or WebView. The admin panel has no access to that data.

**Frontend redirect URL** determines which HTTPS page opens for users. An empty value opens the normal budgeting dashboard. The public website applies the setting on the next visit and the Android release checks it at startup. Android opens the destination in its WebView. The admin and privacy routes stay accessible independently of the redirect.

## Market Watch

The default Market Watch frame uses the [TradingView widget](https://www.tradingview.com/widget-docs/widgets/watchlists/market-overview/) for the [end-of-day BSE Sensex quote](https://www.tradingview.com/widget-docs/markets/asia-pacific/). Nifty 50 and India VIX display a feed-required state until a provider is configured. The free widget could not display those NSE symbols during verification.

To use your own approved real-time market data provider, copy `.env.example` to `.env` and set `MARKET_FEED_URL` and `MARKET_FEED_SOURCE`. Set `MARKET_FEED_TOKEN` if the provider requires a Bearer token. The server fetches the feed over HTTPS, accepts the three known symbols, caches a successful response for 15 seconds, and the quote view refreshes every minute. Each quote has its own latest update time in IST. Missing or invalid symbols display as unavailable.

The provider endpoint or your adapter should return this shape. Values below illustrate the contract.

```json
{
  "quotes": [
    { "symbol": "NIFTY", "value": 25000.25, "changePercent": 0.42, "asOf": "2026-11-27T10:00:00+05:30" },
    { "symbol": "SENSEX", "value": 82000.10, "changePercent": -0.15, "asOf": "2026-11-27T10:00:00+05:30" },
    { "symbol": "INDIAVIX", "value": 12.55, "changePercent": 1.1, "asOf": "2026-11-27T10:00:00+05:30" }
  ]
}
```

## WebView and release

The master and sized PNG assets are in `public/assets`. The 512 × 512 export is ready for the launcher and store graphics workflow.

For deployment, run the Node server behind HTTPS and set `APP_ORIGIN` to the exact public origin, `PRIVACY_EMAIL` to the project’s working privacy address, and `DATA_DIR` to persistent private storage. Serve `/privacy` at a public HTTPS URL. The privacy page reflects the browser app and its quote widget. Review it for the final Android wrapper, permissions, SDKs, server logging, and privacy contact before submission.

The Android wrapper should enable WebView DOM storage for the ledger, handle the CSV and calendar downloads, and preserve the app origin. Goal reminders appear in the app and can be exported to a calendar. The website does not schedule background Android notifications.

Complete Google Play’s [Financial features declaration](https://support.google.com/googleplay/android-developer/answer/13849271) and [Data safety form](https://support.google.com/googleplay/android-developer/answer/10787469) for the final bundle and deployed behavior.
# CPBGM
