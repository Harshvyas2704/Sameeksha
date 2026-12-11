import React from "react";
import { Button, View } from "react-native";
import { useNavigation } from "@react-navigation/native";

export function OnboardingScreen() {
  const navigation = useNavigation();

  return (
    <View>
      <Button title="Continue" onPress={() => navigation.navigate("Home")} />
    </View>
  );
}
