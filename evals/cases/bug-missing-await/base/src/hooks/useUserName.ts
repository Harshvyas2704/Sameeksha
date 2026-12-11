import { useEffect, useState } from "react";
import { getUser } from "../api/users";

export function useUserName(id: string): string {
  const [name, setName] = useState("");

  useEffect(() => {
    getUser(id)
      .then((user) => setName(user.name))
      .catch(() => setName(""));
  }, [id]);

  return name;
}
