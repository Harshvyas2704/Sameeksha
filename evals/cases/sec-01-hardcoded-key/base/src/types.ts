export interface Address {
  city: string;
  street: string;
}

export interface User {
  id: string;
  name: string;
  address?: Address;
}

export interface Order {
  id: string;
  title: string;
}

export interface Task {
  id: string;
  title: string;
  done: boolean;
}

export interface Product {
  id: string;
  name: string;
  price: number;
}

export interface CartItem {
  id: string;
  price: number;
  quantity: number;
}

export interface Review {
  id: string;
  author: string;
  body: string;
}
