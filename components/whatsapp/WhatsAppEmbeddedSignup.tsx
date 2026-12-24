"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

import ui from "@/components/dashboard/ui.module.css";

export type SignupSession = { wabaId: string; phoneNumberId: string };
export type FacebookLoginResponse = { authResponse?: { code?: string }; status?: string };
export type FacebookSdk = {
  init(options: { appId: string; cookie: boolean; xfbml: boolean; version: string }): void;
  login(callback: (response: FacebookLoginResponse) => void, options: Record<string, unknown>): void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
  }
}

export interface InitiateMetaSignupFlowParams {
  sessionData: {
    success?: boolean;
    state?: string;
    appId?: string;
    configId?: string;
    graphVersion?: string;
  } | null;
  fb?: FacebookSdk;
  setWorking: (working: boolean) => void;
  setIsError: (isError: boolean) => void;
  setMessage: (message: string | null) => void;
  onCodeReceived: (code: string) => void;
}

/**
 * Initiates the Meta Embedded Signup flow in the browser.
 * FAILS CLOSED:
 * - Stops immediately if sessionData is missing or invalid.
 * - If FB.init throws, catches exception, stops immediately, sets working to false,
 *   displays sanitized configuration error, and NEVER invokes FB.login.
 */
export async function initiateMetaSignupFlow({
  sessionData,
  fb,
  setWorking,
  setIsError,
  setMessage,
  onCodeReceived,
}: InitiateMetaSignupFlowParams): Promise<boolean> {
  const stateToken = sessionData?.state?.trim();
  const appId = sessionData?.appId?.trim();
  const configId = sessionData?.configId?.trim();
  const graphVersion = sessionData?.graphVersion?.trim() || "v26.0";

  if (!sessionData?.success || !stateToken || !appId || !configId) {
    setWorking(false);
    setIsError(true);
    setMessage("WhatsApp connection is not configured");
    return false;
  }

  if (!fb) {
    setWorking(false);
    setIsError(true);
    setMessage(
      "Meta SDK is not loaded. Please check your browser connection or disable ad-blockers."
    );
    return false;
  }

  // Initialize FB SDK with validated server values (Fail closed if init throws)
  try {
    fb.init({
      appId,
      cookie: true,
      xfbml: true,
      version: graphVersion,
    });
  } catch {
    setWorking(false);
    setIsError(true);
    setMessage(
      "Failed to initialize Meta SDK. Please check your browser settings or try again."
    );
    return false;
  }

  // Launch Meta Embedded Signup
  fb.login(
    (response) => {
      const code = response.authResponse?.code;
      if (!code) {
        setWorking(false);
        setMessage("Meta sign-in did not return authorization. Please try again.");
        return;
      }
      onCodeReceived(code);
    },
    {
      config_id: configId,
      response_type: "code",
      override_default_response_type: true,
      extras: {
        setup: {},
        featureType: "whatsapp_business_app_onboarding",
        sessionInfoVersion: "3",
      },
    }
  );

  return true;
}

export interface CoordinateMetaSignupParams {
  fetchSession: () => Promise<Response>;
  fetchConnect: (body: {
    code: string;
    state: string;
    wabaId: string;
    phoneNumberId: string;
  }) => Promise<Response>;
  fb: FacebookSdk;
  metaFinishEvent: {
    waba_id: string;
    phone_number_id: string;
  };
}

/**
 * Coordinates end-to-end Meta signup flow verifying exact state handoff:
 * 1. Fetches session token.
 * 2. Initiates Meta SDK and obtains authorization code.
 * 3. Sends authorization code, FINISH payload, and EXACT persisted state token to /connect.
 */
export async function coordinateMetaSignupFlow({
  fetchSession,
  fetchConnect,
  fb,
  metaFinishEvent,
}: CoordinateMetaSignupParams): Promise<{
  success: boolean;
  stateUsed: string | null;
  error?: string;
  connectResponse?: any;
}> {
  // 1. Fetch session from server
  const sessionRes = await fetchSession();
  if (!sessionRes.ok) {
    return { success: false, stateUsed: null, error: "Session endpoint returned error." };
  }

  const sessionData = await sessionRes.json();
  const stateToken = sessionData?.state?.trim();
  if (!sessionData?.success || !stateToken) {
    return { success: false, stateUsed: null, error: "Missing state token in session response." };
  }

  let receivedCode: string | null = null;

  // 2. Initiate Meta SDK with validated server values
  const initSuccess = await initiateMetaSignupFlow({
    sessionData,
    fb,
    setWorking: () => {},
    setIsError: () => {},
    setMessage: () => {},
    onCodeReceived: (code) => {
      receivedCode = code;
    },
  });

  if (!initSuccess) {
    return { success: false, stateUsed: null, error: "Meta SDK initiation failed." };
  }

  if (!receivedCode) {
    return { success: false, stateUsed: stateToken, error: "Meta did not return auth code." };
  }

  // 3. Connect via /api/integrations/whatsapp/connect sending the EXACT persisted state token
  const connectRes = await fetchConnect({
    code: receivedCode,
    state: stateToken,
    wabaId: metaFinishEvent.waba_id,
    phoneNumberId: metaFinishEvent.phone_number_id,
  });

  const connectBody = await connectRes.json();
  return {
    success: connectRes.ok && connectBody.success === true,
    stateUsed: stateToken,
    connectResponse: connectBody,
  };
}

export interface WhatsAppEmbeddedSignupProps {
  integrationId?: string | null;
  onConnected?: () => void;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function WhatsAppEmbeddedSignup({
  onConnected,
  onSuccess,
  onCancel,
}: WhatsAppEmbeddedSignupProps) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [success, setSuccess] = useState(false);

  const codeRef = useRef<string | null>(null);
  const sessionRef = useRef<SignupSession | null>(null);
  const stateTokenRef = useRef<string | null>(null);
  const submittedRef = useRef(false);

  // Finish connects via the canonical /api/integrations/whatsapp/connect route
  const finish = useCallback(async () => {
    if (!codeRef.current || !sessionRef.current || submittedRef.current) return;
    submittedRef.current = true;
    setIsError(false);

    try {
      const response = await fetch("/api/integrations/whatsapp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codeRef.current,
          state: stateTokenRef.current,
          ...sessionRef.current,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        status?: string;
        account?: { displayPhoneNumber?: string };
        phone?: { displayPhoneNumber?: string };
      };

      if (!response.ok || !body.success) {
        throw new Error(body.error ?? "WhatsApp connection could not be completed.");
      }

      setSuccess(true);
      const displayPhone =
        body.account?.displayPhoneNumber || body.phone?.displayPhoneNumber;
      setMessage(
        displayPhone
          ? `${displayPhone} is connected.`
          : "WhatsApp Business Account is connected."
      );
      onConnected?.();
      onSuccess?.();
    } catch (error: any) {
      submittedRef.current = false;
      setIsError(true);
      setMessage(error?.message || "WhatsApp connection could not be completed.");
    } finally {
      setWorking(false);
    }
  }, [onConnected, onSuccess]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== "https://www.facebook.com" &&
        event.origin !== "https://web.facebook.com"
      ) {
        return;
      }

      let data: unknown = event.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }

      if (!data || typeof data !== "object") return;
      const payload = data as {
        type?: string;
        event?: string;
        data?: {
          waba_id?: string;
          phone_number_id?: string;
          error_message?: string;
        };
      };

      if (payload.type !== "WA_EMBEDDED_SIGNUP") return;

      if (
        payload.event === "FINISH" &&
        payload.data?.waba_id &&
        payload.data?.phone_number_id
      ) {
        sessionRef.current = {
          wabaId: payload.data.waba_id,
          phoneNumberId: payload.data.phone_number_id,
        };
        void finish();
      } else if (payload.event === "ERROR") {
        setWorking(false);
        setIsError(true);
        setMessage(
          payload.data?.error_message ??
            "Meta could not complete WhatsApp onboarding."
        );
      } else if (payload.event === "CANCEL") {
        setWorking(false);
        setIsError(false);
        setMessage("You closed the Meta window. Nothing changed.");
        onCancel?.();
      }
    };

    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [finish, onCancel]);

  const connect = async () => {
    codeRef.current = null;
    sessionRef.current = null;
    stateTokenRef.current = null;
    submittedRef.current = false;
    setMessage(null);
    setIsError(false);
    setSuccess(false);
    setWorking(true);

    // 1. Fetch validated, persisted CSRF state token and config from server
    let sessionData: {
      success?: boolean;
      state?: string;
      appId?: string;
      configId?: string;
      graphVersion?: string;
      error?: string;
    };

    try {
      const sessionRes = await fetch("/api/integrations/whatsapp/session", {
        method: "POST",
      });

      if (!sessionRes.ok) {
        setWorking(false);
        setIsError(true);
        setMessage("WhatsApp connection is not configured");
        return;
      }

      sessionData = await sessionRes.json();
    } catch {
      setWorking(false);
      setIsError(true);
      setMessage("WhatsApp connection is not configured");
      return;
    }

    // Validate and persist the returned token before launching Meta flow
    if (
      !sessionData?.success ||
      !sessionData?.state ||
      typeof sessionData.state !== "string" ||
      !sessionData.state.trim()
    ) {
      setWorking(false);
      setIsError(true);
      setMessage("WhatsApp connection is not configured");
      return;
    }

    stateTokenRef.current = sessionData.state.trim();

    // FAIL CLOSED: If state, appId, or configId is missing, stop immediately.
    await initiateMetaSignupFlow({
      sessionData,
      fb: window.FB,
      setWorking,
      setIsError,
      setMessage,
      onCodeReceived: (code) => {
        codeRef.current = code;
        void finish();
      },
    });
  };

  return (
    <div>
      <Script src="https://connect.facebook.net/en_US/sdk.js" strategy="afterInteractive" />
      {message && <p role={isError ? "alert" : "status"} className={success ? ui.good : isError ? ui.error : ui.note}>{message}</p>}
      <div className={ui.sheetFoot}>
        <button type="button" className="j10-gold-button" onClick={() => void connect()} disabled={working}>{working ? "Waiting for Meta…" : "Continue with Meta"}</button>
      </div>
    </div>
  );
}
