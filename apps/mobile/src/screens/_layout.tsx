import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { ThemeProvider } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { UtilsProvider, useSettings } from "../contexts/UtilsProvider";
import { LocalDatabase } from "../db/DatabaseProvider";
import { syncCatalog } from "../utils/catalogSync";

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

// Set the animation options. This is optional.
SplashScreen.setOptions({
  duration: 150,
  fade: true,
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  },
});

export default function RootLayout() {
  return (
    <LocalDatabase>
      <UtilsProvider>
        <QueryClientProvider client={queryClient}>
          <ThemedLayout />
        </QueryClientProvider>
      </UtilsProvider>
    </LocalDatabase>
  );
}

function ThemedLayout() {
  const { theme, locale } = useSettings().settings;

  useEffect(() => {
    const sync = () => {
      void syncCatalog(locale).catch((error: unknown) => console.error("Automatic catalog sync failed", error));
    };

    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });

    return () => subscription.remove();
  }, [locale]);

  return (
    <ThemeProvider value={theme}>
      <GestureHandlerRootView style={{ flex: 1 }} onLayout={() => SplashScreen.hide()}>
        <BottomSheetModalProvider>
          <Stack screenOptions={{ contentStyle: { backgroundColor: theme.colors.background } }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="search" options={{ presentation: "modal", headerShown: false, animation: "fade" }} />
            <Stack.Screen name="(media)/movie/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="(media)/tv/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="(media)/tv/season/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="person/[id]" options={{ headerShown: false }} />
          </Stack>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </ThemeProvider>
  );
}
