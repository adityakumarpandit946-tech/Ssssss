interface PlaygamaPlatform {
  sendMessage?: (message: string) => void;
}

interface PlaygamaAdvertisement {
  on?: (eventName: string, callback: (state: string) => void) => void;
  showRewarded?: () => void;
  showInterstitial?: () => void;
}

interface PlaygamaBridgeInstance {
  initialize?: () => Promise<void>;
  platform?: PlaygamaPlatform;
  advertisement?: PlaygamaAdvertisement;
}

declare global {
  interface Window {
    bridge?: PlaygamaBridgeInstance;
  }
}

let initPromise: Promise<void> | null = null;
let bridgeReady = false;
let gameSceneReady = false;
let readySent = false;
let rewardListenerAttached = false;

let activeOnRewarded: (() => void) | null = null;
let activeOnComplete: ((rewarded: boolean) => void) | null = null;
let rewardGrantedThisAd = false;

function handleRewardedState(state: string): void {
  if (state === 'rewarded') {
    if (!rewardGrantedThisAd) {
      rewardGrantedThisAd = true;
      activeOnRewarded?.();
    }
  } else if (state === 'closed' || state === 'failed') {
    const cb = activeOnComplete;
    const wasRewarded = rewardGrantedThisAd;
    activeOnRewarded = null;
    activeOnComplete = null;
    rewardGrantedThisAd = false;
    cb?.(wasRewarded);
  }
}

function flushGameReady(): void {
  if (!bridgeReady || !gameSceneReady || readySent) return;
  try {
    if (window.bridge && window.bridge.platform && typeof window.bridge.platform.sendMessage === 'function') {
      window.bridge.platform.sendMessage('game_ready');
      readySent = true;
    }
  } catch {
    // Ignore bridge messaging errors
  }
}

export function initPlaygamaBridge(): Promise<void> {
  if (initPromise) return initPromise;

  const bridge = window.bridge;
  if (!bridge || typeof bridge.initialize !== 'function') {
    initPromise = Promise.resolve();
    return initPromise;
  }

  initPromise = bridge
    .initialize()
    .then(() => {
      bridgeReady = true;

      if (
        !rewardListenerAttached &&
        bridge.advertisement &&
        typeof bridge.advertisement.on === 'function'
      ) {
        rewardListenerAttached = true;
        bridge.advertisement.on('rewarded_state_changed', handleRewardedState);
      }

      flushGameReady();
    })
    .catch(() => {
      // Playgama Bridge unavailable or running standalone
    });

  return initPromise;
}

export function sendGameReady(): void {
  gameSceneReady = true;
  flushGameReady();
}

export function sendGameplayStart(): void {
  try {
    if (window.bridge && window.bridge.platform && typeof window.bridge.platform.sendMessage === 'function') {
      window.bridge.platform.sendMessage('gameplay_started');
    }
  } catch {
    // Ignore bridge messaging errors
  }
}

export function sendGameplayStop(): void {
  try {
    if (window.bridge && window.bridge.platform && typeof window.bridge.platform.sendMessage === 'function') {
      window.bridge.platform.sendMessage('gameplay_stopped');
    }
  } catch {
    // Ignore bridge messaging errors
  }
}

export function showRewardedAd(
  onRewarded: () => void,
  onComplete: (rewarded: boolean) => void
): void {
  const adApi = window.bridge?.advertisement;

  if (bridgeReady && adApi && typeof adApi.showRewarded === 'function') {
    rewardGrantedThisAd = false;
    activeOnRewarded = onRewarded;
    activeOnComplete = onComplete;
    try {
      adApi.showRewarded();
      return;
    } catch {
      activeOnRewarded = null;
      activeOnComplete = null;
      rewardGrantedThisAd = false;
      onComplete(false);
      return;
    }
  }

  // Fallback for local/standalone testing outside Playgama
  window.setTimeout(() => {
    onRewarded();
    onComplete(true);
  }, 1200);
}

export function showInterstitialAd(): void {
  try {
    const adApi = window.bridge?.advertisement;
    if (bridgeReady && adApi && typeof adApi.showInterstitial === 'function') {
      adApi.showInterstitial();
    }
  } catch {
    // Ignore interstitial failures outside portal
  }
}
