---
id: 0fcec8f5-e843-46ba-8d50-403feeb2c326
title: React Hooks useEffect, Custom Hooks, and Context API
slug: lecture-10
semesterId: semester-4
subjectId: semester-4/web-technologies
type: lecture-notes
description: Understanding the useEffect Hook for managing side effects, including API fetching, dependency arrays, and cleanup functions. Learning how to create and reuse custom Hooks to share component logic, and exploring the React Context API to share data between components without prop drilling. Includes practical examples of API requests, counters, theme management, and comparisons between the three concepts.
lectureLabel: Lecture 10
lectureNumber: 10
lectureDate: 2026-11-18
order: 10
language: en
tags: []
status: published
---

# **React Hooks: useEffect, Custom Hooks, and Context API**

## **1.&#x20;**`useEffect`**&#x20;Hook**

- It lets you perform side effects like fetching data, updating the DOM, setting timers, etc.
- A side effect is an operation that interacts with something outside the component's rendering process.
- Examples:
  - Fetching data from an API.
  - Updating the browser tab title.
  - Setting timers.
  - Adding event listeners.
  - Subscribing to external services.

### **Syntax**

```jsx
useEffect(() => {
  // Effect logic

  return () => {
    // Cleanup logic (optional)
  };
}, [dependencies]);
```

The `useEffect` Hook accepts two main arguments:

1. **Callback function:** Contains the side-effect logic.
2. **Dependency array:** Determines when the effect should execute again.

The dependency is the value that determines when the effect runs. Whenever a dependency changes, the effect executes again after rendering.

In simple words, the execution of the callback function is based on dependencies.

There are three types of dependencies:

1\. **No Dependency Array:** Runs after every render.

```jsx
useEffect(() => {
  console.log("Component rendered");
});
```

2\. **Empty Dependency&#x20;**`[]`**:** Runs after the initial render and does not run again after ordinary updates.

```jsx
useEffect(() => {
  console.log("Component mounted");
}, []);
```

3\. **Dependency&#x20;**`[search]`**:** Runs after the initial render and whenever the `search` value changes.

```jsx
useEffect(() => {
  console.log("Search changed:", search);
}, [search]);
```

**Note:** In React Strict Mode (development), React may run an additional setup and cleanup cycle to help identify potential bugs.

### **Example: Fetching Data from an API**

```jsx
import { useEffect, useState } from "react";

function UsersList() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("https://jsonplaceholder.typicode.com/users")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Failed to fetch users");
        }
        return response.json();
      })
      .then((data) => {
        setUsers(data);
        setLoading(false);
      })
      .catch((error) => {
        setError(error.message);
        setLoading(false);
      });
  }, []);

  if (loading) return <h1>Loading...</h1>;
  if (error) return <h1>{error}</h1>;

  return (
    <div>
      {users.map((user) => (
        <p key={user.id}>{user.name}</p>
      ))}
    </div>
  );
}

export default UsersList;
```

## **2. Cleanup Function**

- A cleanup function is a function returned from `useEffect` that removes or stops an existing side effect.
- It is used to prevent unnecessary operations and memory leaks.

Examples:

- Clearing timers.
- Removing event listeners.
- Cancelling or ignoring outdated requests.
- Unsubscribing from subscriptions.

### **Example**

```jsx
useEffect(() => {
  console.log("Effect started");

  return () => {
    console.log("Effect cleaned up");
  };
}, []);
```

**Explanation:**

- The first function executes the side effect.
- The returned function is the cleanup function.
- React runs cleanup before rerunning an effect whose dependencies have changed.
- React also runs cleanup when the component is removed (unmounted).

### **Summary of useEffect Dependencies**

| Syntax                                    | When does it execute?                                            |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `useEffect(() => {})`                     | After every render                                               |
| `useEffect(() => {}, [])`                 | After initial render                                             |
| `useEffect(() => {}, [count])`            | After initial render and whenever count changes                  |
| `useEffect(() => { return cleanup }, [])` | Cleanup when component unmounts (also during Strict Mode checks) |

## **3. Custom Hooks**

- A custom hook is a function that uses built-in Hooks to share logic.
- It is a user-defined Hook for reusing React features or logic.
- It helps us avoid writing the same logic repeatedly in different components.
- A custom Hook must:
  - Start with the word `use`.
  - Be a JavaScript function.
  - Follow the Rules of Hooks.
  - Be called from a React component or another custom Hook.

### **Why do we need Custom Hooks?**

Suppose two components need to maintain a counter.

Without a custom Hook, we may write the same counter logic in both components.

With a custom Hook, we write the logic once and reuse it in different components.

### **Example**

```jsx
import { useState } from "react";

function useCounter(initialValue = 0) {
  const [count, setCount] = useState(initialValue);

  const increment = () => setCount((prev) => prev + 1);
  const decrement = () => setCount((prev) => prev - 1);
  const reset = () => setCount(initialValue);

  return { count, increment, decrement, reset };
}

export default useCounter;
```

### **Explanation**

- `useCounter()` is our custom Hook.
- `useState()` manages the counter value.
- `increment()` increases the counter.
- `decrement()` decreases the counter.
- `reset()` resets the counter to its initial value.
- `return` makes the state and functions available to components.

### **Usage**

```jsx
import useCounter from "./useCounter";

function Counter() {
  const { count, increment, decrement, reset } = useCounter(0);

  return (
    <div>
      <h2>Counter: {count}</h2>

      <button onClick={increment}>Increase</button>
      <button onClick={decrement}>Decrease</button>
      <button onClick={reset}>Reset</button>
    </div>
  );
}

export default Counter;
```

**Reusing the Custom Hook:**

We can use the same custom Hook in another component.

```jsx
function Product() {
  const { count, increment } = useCounter();

  return (
    <div>
      <h2>Product Quantity: {count}</h2>
      <button onClick={increment}>Add Product</button>
    </div>
  );
}
```

**Important:** Each component gets its own independent counter state. Custom Hooks share logic, not state between components.

## **4. Context API in React**

### **Definition**

- The Context API is a built-in React feature that allows us to share data between multiple components without passing props manually through every intermediate component.
- It helps solve a problem called **Prop Drilling**.

### **Understanding Prop Drilling**

Suppose we have the following component structure:

```jsx
App
 └── Dashboard
      └── Profile
           └── User
```

Suppose the `App` component has a username that the `User` component needs.

Without Context API:

- We must pass the username from `App` to `Dashboard`.
- Then from `Dashboard` to `Profile`.
- Finally, from `Profile` to `User`.

Even if `Dashboard` and `Profile` do not need the username, they must pass it to the next component.

This is called **Prop Drilling**.

Context API solves this problem by allowing components to access shared data directly.

### **Three Main Steps of Context API**

1. Create Context.
2. Create a Provider.
3. Consume Context using `useContext()`.

### **Step 1: Create Context**

```jsx
import { createContext } from "react";

const ThemeContext = createContext(null);

export default ThemeContext;
```

**Explanation:**

- `createContext()` creates a Context object.
- `ThemeContext` stores the reference to our shared context.
- `null` is the default value when no matching Provider exists.

### **Step 2: Create a Provider**

A Provider makes the shared data available to the components inside it.

**themeProvider.jsx**

```jsx
import { createContext, useState } from "react";

const ThemeContext = createContext(null);

function ThemeProvider({ children }) {
  const [theme, setTheme] = useState("light");

  function toggle() {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export { ThemeContext };
export default ThemeProvider;
```

**Explanation:**

- `ThemeProvider` is a component that provides shared data.
- `useState()` stores the current theme.
- `toggle()` changes the theme between light and dark.
- `value` contains the data and functions we want to share.
- `children` represents all the components placed inside the Provider.

### **Step 3: Wrap App with ThemeProvider**

**main.jsx**

```jsx
import { createRoot } from "react-dom/client";
import App from "./App";
import ThemeProvider from "./themeProvider";

createRoot(document.getElementById("root")).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>,
);
```

**Explanation:**

- We wrap the `App` component inside `ThemeProvider`.
- Now all components inside `App` can access the shared theme.

### **Step 4: Consume Context using useContext()**

**App.jsx**

```jsx
import { useContext } from "react";
import { ThemeContext } from "./themeProvider";

function App() {
  const { theme, toggle } = useContext(ThemeContext);

  return (
    <div className={theme === "light" ? "bg-white" : "bg-black"}>
      <h1>Current Theme: {theme}</h1>

      <button onClick={toggle}>Toggle Theme</button>
    </div>
  );
}

export default App;
```

**Explanation:**

- `useContext(ThemeContext)` accesses the shared context.
- `theme` gives us the current theme.
- `toggle` allows us to change the theme.
- Clicking the button switches between light and dark themes.

### **Advantages of Context API**

1. Reduces prop drilling.
2. Makes shared data accessible to multiple components.
3. Reduces unnecessary prop passing.
4. Helps manage global application data.
5. Built into React, so no additional library is required.

### **When should we use Context API?**

Common use cases include:

- Authentication information (logged-in user).
- Theme settings (light/dark).
- Language settings.
- Shopping cart information.
- Application-wide preferences.

**Note:** Context API is not a complete replacement for all state management solutions. For complex applications, Redux or other state management libraries may be more appropriate.

## **5. Comparison of the Three Concepts**

| Feature      | Custom Hook            | useEffect           | Context API            |
| ------------ | ---------------------- | ------------------- | ---------------------- |
| Purpose      | Reuse logic            | Handle side effects | Share data             |
| Type         | Developer-defined Hook | Built-in Hook       | Built-in React feature |
| Example      | useCounter             | API fetching        | Theme management       |
| Main benefit | Code reusability       | Synchronization     | Avoid prop drilling    |

## **6. Practical Assignments**

### **Assignment 1: Custom Hook**

Create a custom Hook named `useCounter`.

Requirements:

- Initialize counter at 0.
- Create an increment function.
- Create a decrement function.
- Create a reset function.
- Use the custom Hook in two different components.

### **Assignment 2: useEffect**

Create a digital timer using `useEffect`.

Requirements:

- Start counting from 0.
- Increase the counter every second.
- Add a Stop button.
- Add a Reset button.
- Clear the interval properly using cleanup.

### **Assignment 3: Context API**

Create a shopping cart application using Context API.

Requirements:

- Create a `CartContext`.
- Create a `CartProvider`.
- Add products to the cart.
- Remove products from the cart.
- Display the total number of products.
- Access cart information from multiple components.

### **Assignment 4: Combined Project**

Create a small React application using all three concepts.

Requirements:

- Use Context API for light/dark theme.
- Use a custom Hook for counter functionality.
- Use `useEffect` to update the browser tab title.

## **7. Common Mistakes**

1. Forgetting the dependency array when you want an effect to run only under specific conditions.
2. Thinking an empty dependency array means an effect can never run more than once in development Strict Mode.
3. Forgetting to return a cleanup function when using timers or event listeners.
4. Calling Hooks inside loops, conditions, or nested functions.
5. Naming custom Hooks without the `use` prefix.
6. Thinking custom Hooks share state between components. They share logic, not state.
7. Using `useContext()` without placing the component inside the appropriate Provider.
8. Forgetting to pass shared data through the Provider's `value` prop.

## **8. Short Exam Notes**

- **useEffect:** Performs side effects in React components.
- **Side Effect:** An operation that interacts with something outside the rendering process.
- **Dependency Array:** Determines when an effect runs again.
- **No Dependency Array:** Runs after every render.
- **Empty Dependency&#x20;**`[]`**:** Runs after initial render.
- `[count]`**:** Runs after initial render and whenever count changes.
- **Cleanup Function:** Stops or removes an existing side effect.
- **Custom Hook:** A developer-defined function that reuses React Hook logic.
- **Custom Hook Naming:** Must start with `use`.
- **Prop Drilling:** Passing props through intermediate components unnecessarily.
- **Context API:** Shares data between components without manually passing props through every level.
- `createContext()`**:** Creates a Context object.
- **Provider:** Makes shared data available to child components.
- `useContext()`**:** Allows a component to access context data.
- **Custom Hooks share logic, not state.**

## **9. Review Questions**

1. What is the purpose of `useEffect`?
2. What is a side effect? Give three examples.
3. What is the difference between an empty dependency array and no dependency array?
4. What is a cleanup function?
5. What is a Custom Hook?
6. Why must a Custom Hook start with `use`?
7. Can we use built-in Hooks inside a Custom Hook?
8. Do Custom Hooks share state between components?
9. What is Context API?
10. What is Prop Drilling?
11. What is the purpose of `createContext()`?
12. What is the purpose of `useContext()`?
13. What is the difference between Props and Context API?

**Important correction to remember:** `useEffect` is not simply a function that executes when a dependency changes. It also executes after the initial render when the component first mounts. This is important for exam questions.
