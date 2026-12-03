import "../src/lib/location-task";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
export default function RootLayout(){return <SafeAreaProvider><StatusBar style="auto"/><Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:"#ffffff"}}}><Stack.Screen name="index"/><Stack.Screen name="auth/callback"/></Stack></SafeAreaProvider>}
