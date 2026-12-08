// Make Node's fetch honour HTTPS_PROXY when one is configured (corporate/cloud
// proxies). Without a proxy variable this does nothing.
import { setGlobalDispatcher, EnvHttpProxyAgent } from 'undici';

if (process.env.HTTPS_PROXY || process.env.https_proxy) {
  setGlobalDispatcher(new EnvHttpProxyAgent());
}

export const USER_AGENT = 'EventsU-data-script/0.1 (student campus event map)';
