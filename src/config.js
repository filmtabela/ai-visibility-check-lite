'use strict';

// The only place that names the brand site. If the domain ever changes,
// change SITE_URL here (or set the AIVC_SITE_URL environment variable).
const SITE_URL = process.env.AIVC_SITE_URL || 'https://ftech.co.in';

module.exports = { SITE_URL };
