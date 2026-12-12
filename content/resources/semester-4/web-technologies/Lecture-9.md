---
id: 9a24425b-6660-497c-817e-e6f2ac737c8b
title: React Hooks and useState Hook
slug: lecture-9
semesterId: semester-4
subjectId: semester-4/web-technologies
type: lecture-notes
description: Reviewing React fundamentals, including ReactJS, component-based architecture, JSX, props, children props, and an introduction to React Hooks. Understanding how Hooks manage component state, side effects, and reusable logic, with a focus on the useState Hook, state variables, setter functions, initial state, and practical examples such as counters, themes, and API data.
lectureLabel: Lecture 9
lectureNumber: 9
lectureDate: 2026-11-11
order: 9
language: en
tags: []
status: published
---

# Review through everything that we studied

## What is ReactJS

- It is UI library used for creating UIs in web development
- It is component based.
- A component is simply a function that returns JSX
- And JSX is JavaScript + HTML

```jsx
<p>{Stay Breezy Brotha}</p>
```

- What are props?
  - It is a property that a component receive.
  - We have a type of props which are called children props:
    - All tags and content inside open tag and close tag.
      - Whenever we want to access it we used the `props.children` or dot notation or the bracket notation for accessing the children props. In simple words these props contain all the children of that tag like:

```jsx
<div>
	<h1>Stay Breezy Brotha</h1>
	<p>Always try to be breezy ;)<p>
</div>
```

In here the `h1` and `p` are in the children props which can be either destructure or accessed by normal dot or bracket notation.

---

# New Topic

## React Hook

- As we already know that a component is a function where we can define the logic with the html.
- Hook is a special function which is going to return logic
- Or in other words we can say it is a special function to manage state, side effect operation or reuse logic.
- It is mainly used for step management which means to store a value in our app and update it or access it or do side effect operation like while browsing besides that we can run other tasks as well or we can use it to reuse a logic like creating a counter and then the logic of incrementing or decrementing can be done with hooks.
- React Hooks always starts with the `use` keyword like:
  - `useState`
  - `useEffect`
  - `useAPI (Custom Hook)`
  - `useContext`
  - `UseMemo`
  - `And so on`

### `useState` Hook

- Definition: It is used to manage state
- It means to store a value access it or update it an example can be a counter which's value is stored in the `useState`.
- Another example is creating a theme so the value of being dark or light is stored in `useState`.
- Another example is like when we get data from API we can store that data in useState
- In simple we should remember that whenever we want to store data we should use `useState`

#### Syntax

```jsx
const [count, setCount] = useState(0);
```

In here the `count` is a holder which holds the value and then the `setCount` is a setter function which can be used to set the value of `count`.
We can not directly update or set the value of `count` instead we should use `setCount`.
`useState` is the initial state like where the first value of `count` is set.
We must use it to store date or a value in it.
The reason that we don't store data in normal variable is that we can only access it directly which means we can only read it directly if we want to update the data we should use the setter function which implements the abstraction concept.
