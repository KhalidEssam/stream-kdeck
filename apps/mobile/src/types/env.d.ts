declare global {
  namespace NodeJS {
    interface ProcessEnv {
      readonly EXPO_PUBLIC_KDECK_WEB_URL?: string;
      readonly EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?: string;
      readonly EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?: string;
      readonly EXPO_PUBLIC_AGENT_WS_URL?: string;
    }
  }

  var process: {
    env: NodeJS.ProcessEnv;
  };
}

export {};
