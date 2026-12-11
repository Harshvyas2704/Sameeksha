import React from "react";
import { Button, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { DEFAULT_PREFS, savePrefs } from "../storage/prefs";

export function OnboardingScreen() {
  const navigation = useNavigation();

  const onSkip = () => {
    savePrefs(DEFAULT_PREFS);
    navigation.navigate("Home");
  };

  return (
    <View>
      <Button title="Continue" onPress={() => navigation.navigate("Home")} />
      <Button title="Skip" onPress={onSkip} />
    </View>
  );
}
