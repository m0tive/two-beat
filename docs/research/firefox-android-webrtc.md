*Context: written after the step 0b `#/link` tests failed between two Android Firefox 162 phones on the same home Wi-Fi. See also [the Cloudflare TURN proposal](../proposals/cloudflare-turn.md).*

# WebRTC data channels on Firefox for Android (v162) vs Chrome for Android: research report

Date: 2026-12-17. Limitation: bugzilla.mozilla.org, searchfox.org and lists.w3.org were not reachable during this research. Bugzilla facts below come from search-result snippets only and are marked [snippet]. Anything not read from a primary page is marked UNVERIFIED.

## 1. Summary: likely causes, ranked

1. **Wi-Fi AP/client isolation (or no hairpin NAT) on the "shared" network. Confidence: high (~60-70%).**
   Test 3 had real private IPv4 and IPv6 host candidates on both phones, and pairs private-v4<->private-v4 and v6<->v6 got zero responses. With working LAN paths, same-subnet pairs succeed almost immediately. Both IPv4 and IPv6 LAN pairs failing together points at the network dropping phone-to-phone traffic, not at ICE or a browser bug. Test 1/2 (host-mDNS -> remote srflx) also fails, and that is the expected result when both phones sit behind the same NAT without hairpinning. Guest, hotel, ISP-hotspot and some mesh networks commonly isolate clients; the test network was a home mesh router, the suspected cause. No reachable relay existed to rescue it (see 3).
2. **No TURN relay actually available. Confidence: high that it contributed, cause unknown.**
   All TURN/STUN probes returned 701, which means "could not reach the server" (see Q3), so no relay candidate was gathered. A working relay would have bypassed cause 1. Likely reasons: UDP/3478 and TCP/3478 blocked on the network, or PeerJS's free TURN being dead or throttled (UNVERIFIED, see Q3).
3. **mDNS obfuscation without usable resolution (Test 1/2 only). Confidence: medium.**
   It explains why Tests 1/2 never showed LAN pairs. It is not the root cause of Test 3, which had real host candidates.
4. **Android 16/17 Local Network Protection blocking LAN traffic. Confidence: low (~10%).**
   Google's docs say enforcement applies only to apps targeting SDK 37 or higher. Legacy apps with INTERNET get an implicit grant, and on Android 16 it is opt-in only via adb compat flag. Firefox's targetSdk for v162 is UNVERIFIED. If Firefox moved to targetSdk 37 and has not added ACCESS_LOCAL_NETWORK, it would fail exactly as seen, so check it (see section 4). It is cheap to rule out.
5. **Firefox-for-Android ICE/interface bug. Confidence: low-medium (~10-15%).** Plausible but nothing specific found.

## 2. Findings per question

### Q1. mDNS host-candidate obfuscation and resolution on Firefox Android
- Pref `media.peerconnection.ice.obfuscate_host_addresses` controls mDNS hiding. Bug 2011711, "Enable media.peerconnection.ice.obfuscate_host_addresses on Android", is RESOLVED, with tracking reference to Firefox ~149 [snippet]: https://bugzilla.mozilla.org/show_bug.cgi?id=2011711. So Android in 162 likely obfuscates by default, matching Test 1/2. Bug 1581947, "mDNS on Android" [snippet], is still OPEN: https://bugzilla.mozilla.org/show_bug.cgi?id=1581947. The Tor Browser issue proposes the same: https://gitlab.torproject.org/tpo/applications/tor-browser/-/issues/41667
- Lifting rule: the observation (real host candidates while a gUM stream was live) matches the W3C/IETF rule that host candidates are exposed only when the page has captured media or holds persistent capture permission. Spec background: https://datatracker.ietf.org/doc/draft-ietf-mmusic-mdns-ice-candidates/ (not fetched). The Firefox-specific distinction between active capture and persistent permission is UNVERIFIED (searchfox was blocked). Empirically in Test 3: active capture lifted it.
- Resolving remote .local candidates: Firefox implements its own mDNS in mtransport/nICEr, not Android's resolver. Open bug 1691189, "Firefox not responding to mDNS request for WebRTC candidates" (reported on Firefox 85 Android, still open per snippet): https://bugzilla.mozilla.org/show_bug.cgi?id=1691189. Bug 1698141, "mDNS ICE candidates breaks WebRTC-P2P between two computers on same private LAN" [snippet]: https://bugzilla.mozilla.org/show_bug.cgi?id=1698141 reports disabling the pref fixed it. Bug 1507700, mDNS candidates from Chrome rejected by Firefox, fixed in 65 [snippet]: https://bugzilla.mozilla.org/show_bug.cgi?id=1507700. So Firefox-to-Firefox mDNS on LAN is known-fragile, and multicast on Wi-Fi is often filtered by the same isolation or IGMP snooping that kills cause 1.
- Android's own resolver does support .local since Nov 2021 but excludes VPN and mobile data (Bug 1810175 [snippet]: https://bugzilla.mozilla.org/show_bug.cgi?id=1810175); this is about page URL lookups and not clearly used by WebRTC. WifiManager.MulticastLock relevance to Fenix: UNVERIFIED, no source found.

### Q2. Android connectivity bugs / Local Network Protection
- Official doc: https://developer.android.com/privacy-and-security/local-network-permission
  - Android 17 (API 37): enforced only "for apps targeting Android 17 or higher"; permission ACCESS_LOCAL_NETWORK (NEARBY_DEVICES group). Legacy apps (target <37) "receive an implicit permission grant ... temporary".
  - Android 16: opt-in only via `adb shell am compat enable RESTRICT_LOCAL_NETWORK <pkg>` plus NEARBY_WIFI_DEVICES; default "Local network access is open". The Android 16 guidance is now marked deprecated.
  - When blocked: TCP times out, UDP gives EPERM; applies to TCP/UDP unicast, multicast, broadcast in and out, `.local` resolution too; WebView inherits the host app's state. Doc has a "Browsers" note recommending `android_getnetworkblockedreason()` (ANDROID_NETWORK_BLOCKED_REASON_LNP).
  - Implication: unless Firefox 162 targets SDK 37 without requesting the permission, LNP does not block it. Whether Firefox targets 37: UNVERIFIED. Symptom signature if it did: UDP EPERM on LAN, internet fine. That matches "0 responses" but also matches client isolation.
- Other Android factors (general knowledge, UNVERIFIED for Firefox): battery saver/doze, backgrounding the tab (any tab switch to the other phone's screen during the 11 s timeout), Private DNS, VPN or "Wi-Fi assistant". Keep the page foreground and screen on.
- No specific Fenix Wi-Fi interface-enumeration (wlan0) bug found in searches.

### Q3. Error 701 and PeerJS TURN
- 701 is a WebRTC-specific code: no host candidate could reach the STUN/TURN server; fires once per configured server URL. MDN: https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection/icecandidateerror_event ; spec text quoted in https://webrtc.googlesource.com/src/+/b31ade36ffb6d70c8f85966dc6b7f33c9ed97866. MDN says the event is Baseline 2026 newly available (Firefox support version not confirmed).
- 701 for stun.l.google.com but a srflx still gathered is a contradiction worth noting: either some of the other STUN servers/paths answered (srflx could come from a different server or another interface), or Firefox reports 701 spuriously, for example for a per-interface/per-address-family (v6-only host to v4 server) attempt; Chromium even has a commit "suppress icecandidateerror for incompatible address family" (link above) addressing this class. Spurious reporting on Firefox is plausible but UNVERIFIED. Do not treat 701 as proof the server is down.
- PeerJS defaults (lib/util.ts): STUN stun.l.google.com:19302, TURN turn:eu-0.turn.peerjs.com:3478 and turn:us-0.turn.peerjs.com:3478, username `peerjs`, credential `peerjsp`: https://github.com/peers/peerjs/blob/master/lib/util.ts. These are UDP-style turn: URLs on 3478 only, no TLS/443. A maintainer said in Jan 2024 an earlier free TURN was discontinued ("best-effort"): https://github.com/peers/peerjs/issues/1182. Whether the current eu-0/us-0 servers work in late 2026 is UNVERIFIED; the 701s seen suggest at best they are blocked on that network. Test with a TURN checker or a relay from another vantage point (see recommendations).

### Q4. getStats on Firefox
- Candidate-pair `requestsSent`, `requestsReceived`, `responsesReceived`, `responsesSent` appear not implemented/unreliable in Firefox historically: Bug 1542938 (implement currentRTT/totalRTT/responsesReceived) is open [snippet]: https://bugzilla.mozilla.org/show_bug.cgi?id=1542938 ; a WPT-results listing showed these FAIL for Firefox [snippet] (https://bugzilla.mozilla.org/show_bug.cgi?id=1796115). MDN page for field: https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidatePairStats/requestsSent. Conclusion: zeros from Firefox are NOT evidence of no traffic; the "0 responses" reading should be re-based on state and `nominated`/`state` transitions, not those counters.
- More reliable on Firefox (general, UNVERIFIED per-field): candidate-pair `state` (frozen/waiting/in-progress/succeeded/failed), `nominated`, `bytesSent/Received` for the selected pair; `local-candidate`/`remote-candidate` entries (address, port, candidateType, protocol); `iceConnectionState`/`iceGatheringState` event timelines; `about:webrtc` (desktop and, via about: pages, limited on Android) for ICE logs.

### Q5. Chrome for Android
- Chrome uses mDNS obfuscation too (spec origin: https://groups.google.com/g/discuss-webrtc/c/6stQXi72BEU). Chromium resolves remote .local through its own mDNS responder and, in practice, same-LAN Chrome-to-Chrome works on ordinary home Wi-Fi; exact Android behavior UNVERIFIED.
- Chrome's Local Network Access permission prompt shipped in Chrome 142 (https://developer.chrome.com/blog/local-network-access); WebSocket/WebTransport/WebRTC gating was announced as "soon", shipped status UNVERIFIED. Android adds its own LNP; Chrome as a Google app likely handles it (UNVERIFIED).
- A May 2026 W3C WebRTC thread reports macOS 26+ OS-level Local Network prompts triggered by mDNS in RTCPeerConnection (not Android): https://lists.w3.org/Archives/Public/public-webrtc/2026May/0010.html (search snippet).
- Key point: Chrome would NOT help if the AP isolates clients (cause 1), because that is network-level. It would help for causes 3-5.

## 3. Recommendations

Game-side ICE:
1. Request mic permission (and keep the track live) during setup, as already decided, so host candidates are real. Keep it open until ICE connected.
2. Provide our own `iceServers`: multiple STUN (Google plus e.g. stun.cloudflare.com:3478) and a TURN with TCP and TLS fallbacks: `turn:host:3478?transport=udp`, `turn:host:3478?transport=tcp`, `turns:host:443?transport=tcp`. Use a credentialed free tier (Metered/Open Relay, ExpressTURN: https://www.expressturn.com/docs/peerjs) or self-hosted coturn on 443 with TLS. Public PeerJS TURN (UDP/3478) is the weakest option.
3. Set `iceCandidatePoolSize: 2-4` and consider `iceTransportPolicy: "relay"` as a fallback attempt (guarantees TURN path if any exists; also works through isolation).
4. Longer timeouts: do not declare failure at ~11 s; treat `disconnected/failed` and try ICE restart (`restartIce()`) once both sides are confirmed present via the broker. Synchronise attempts: broker handshake, then a "both ready" message before each attempt, so both ICE agents run concurrently.
5. User guidance: "Turn off client isolation / use home Wi-Fi not guest or shared network; or use mobile data on one phone"; mention Chrome as an alternative but know it does not fix isolation.

Diagnostics to add (feasible in a static page):
- Same-device loopback test: two RTCPeerConnections in one page over a data channel; passes => browser WebRTC stack basically fine. (Distinguishes Firefox bug from network.)
- Reachability of a known peer: connect to a public echo/relay (a TURN-relay test via `iceTransportPolicy:"relay"`; a Cloudflare/Google STUN srflx check) to show internet-side UDP works.
- Host-pair matrix log: for each attempt record local/remote candidate types, addresses, protocol, pair states every 500 ms, plus `iceConnectionState` timeline and icecandidateerror (code, url, text).
- Compare 3 runs: (a) both on Wi-Fi, (b) one phone on mobile data (isolates NAT/hairpin vs LAN; if (b) works through srflx or relay, LAN/isolation is the problem), (c) both on a phone hotspot (no isolation, same-subnet). If (c) works and Wi-Fi fails => client isolation, high-confidence verdict.
- Run once with `about:config` pref `media.peerconnection.ice.obfuscate_host_addresses=false` (needs Nightly/Beta on Android) to separate mDNS issues.
- LNP check: on Android 17, Settings > Apps > Firefox > Permissions > Nearby devices (or "local network") and see whether Firefox lists it; also see `aapt`/Play listing for targetSdk (UNVERIFIED approach).
- Cross-browser: same two phones, Chrome<->Chrome, then Chrome<->Firefox.

## 4. Open questions / next tests
- Fetch (needs bugzilla.mozilla.org, searchfox.org allowed): bugs 2011711, 1581947, 1691189, 1698141; searchfox for `obfuscate_host_addresses` to confirm the exact capture-vs-permission rule; Firefox Android targetSdk (mobile/android/geckoview build config).
- Is the mDNS candidate in Test 1/2 resolved by the peer at all? Look for peer-reflexive remote candidates in getStats.
- Do the PeerJS TURN hosts accept allocations from a different network (curl/turnutils_uclient from a server)? Check from a laptop on the same Wi-Fi.
- Does the router expose "AP isolation"/"guest" setting? Can a laptop on the same Wi-Fi ping a phone?
