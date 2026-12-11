import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import type { User } from "../types";

export function ProfileScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const response = await fetch("https://api.example.com/me");
        setUser(await response.json());
      } catch {
        setError(true);
      }
    };
    void load();
  }, []);

  if (error) return <Text>Could not load your profile.</Text>;
  if (!user) return <ActivityIndicator />;
  return <Text>{user.name}</Text>;
}
