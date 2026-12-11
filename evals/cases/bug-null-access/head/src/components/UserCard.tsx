import React from "react";
import { Text, View } from "react-native";
import type { User } from "../types";

export function UserCard({ user }: { user: User }) {
  return (
    <View>
      <Text>{user.name}</Text>
      <Text>{user.address.city}</Text>
    </View>
  );
}
