// Company-wide survey v2 site settings. Only this file changes between test and real use.
// endpoint: Apps Script web app URL (…/exec) of the NEW v2 project, filled in only after the deploy approval.
//           Empty = the page says the address is not set yet (no answer leaves the browser).
// The survey is always anonymous (no name field); there is no mode switch.
window.SURVEY_CONFIG = {
  endpoint: "https://script.google.com/macros/s/AKfycbzoP-R-TKd9z3A-42U4tWpv2GEcIpb4MyQbXxgM_-3aP8XkmNLogCqRjRd9JnvcwPzc/exec",
  example: false,                       // true marks every row as a test row (example=Y, dropped by the tally)
  storagePrefix: "geosr-ai-survey-v2"   // differs from the 예보사업부 and abolished 전사 sites (same github.io origin)
};
