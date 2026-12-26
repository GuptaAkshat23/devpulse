// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

Sentry.init({
  enabled: process.env.NODE_ENV === "production",
  dsn: "https://f822fea56948870932d3835fd939301e@o4511531373756416.ingest.de.sentry.io/4511531374084176",

  // Trace 10% of requests
  tracesSampleRate: 0.1,

  // Error reports must not carry user data: requests here include GitHub and
  // Slack data, and session cookies.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    stackFrameVariables: false,
  },
});
