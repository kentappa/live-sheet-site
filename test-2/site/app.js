'use strict';

const endpoint = window.TEST_TWO_WEB_APP;
if (typeof endpoint === 'string' && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint.trim())) {
  const viewer = document.getElementById('viewer');
  viewer.src = endpoint.trim();
  document.getElementById('open').href = viewer.src;
  document.getElementById('empty').hidden = true;
  document.getElementById('fallback').hidden = false;
  viewer.hidden = false;
}
