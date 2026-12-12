---
id: 811953ca-89d8-48c5-89ec-2467cd9a539a
title: SQL JOINs in Oracle Database
slug: lecture-10
semesterId: semester-4
subjectId: semester-4/database-administration
type: lecture-notes
description: Understanding SQL JOINs in Oracle AI Database 26ai, including INNER JOIN, LEFT JOIN, RIGHT JOIN, and FULL OUTER JOIN, their syntax, differences, practical examples, and retrieving related data from multiple tables
lectureLabel: Lecture 10
lectureNumber: 10
lectureDate: 2026-11-14
order: 10
language: en
tags: []
status: published
---

# **SQL JOINs**

## **Definition**

- The literal meaning of JOIN is to combine something.
- In SQL, JOIN is used to combine data from two or more tables based on a related column between them.

## **Key Points**

### **Example of JOIN**

A JOIN allows us to retrieve related information from different tables.

![DbSchema | How to Document PostgreSQL Databases](https://images.openai.com/static-rsc-4/CKyWQJGe-rBydefqo_kPklcUUpttp_rTAoatuHkmUsEkJqBGN8pItOUBP0LfxUriFiF2cVbdN4xyNq4AC3uX3lM3Ruq_e4NLnxbTVEhz0bBZTSeBE0935AqX0th6cIXpfVrBp3dXettYNJxBdz7ZpH6l2-Gg4aA79s3HBm4w3eU?purpose=inline)

## **The Four JOIN Types**

### **1. INNER JOIN**

If we have data in two tables, INNER JOIN will give us only the matching records from both tables.

#### **Example**

We have a table called `customer_table`.

| cust_id | cust_name |
| ------- | --------- |
| 1       | Ali       |
| 2       | Khan      |
| 3       | Jan       |
| 4       | Hameed    |

And we have another table called `payment_table`.

| P_id | P_mode    | cust_id |
| ---- | --------- | ------- |
| 1    | Credit    | 1       |
| 2    | Self Pay  | 2       |
| 3    | COD       | 3       |
| 4    | Different | 5       |

If we use INNER JOIN, it will give us only matching rows from both tables, like this:

| cust_id | cust_name | P_mode   |
| ------- | --------- | -------- |
| 1       | Ali       | Credit   |
| 2       | Khan      | Self Pay |
| 3       | Jan       | COD      |

In this example, we used INNER JOIN to show only the matching rows. We had two tables, `customer_table` and `payment_table`, but we wanted to view only the customers who have matching payment records.

#### **Syntax**

```sql
SELECT column_name(s)
FROM TableA
JOIN TableB
ON TableA.column_name = TableB.column_name;

-- Example
SELECT *
FROM customer c
JOIN payment p
ON c.customer_id = p.customer_id;
```

### **2. LEFT JOIN**

- It gives us all the records from the left table and only the matching records from the right table.
- It is also called `LEFT OUTER JOIN`.
- If there is no matching record in the right table, its columns will contain `NULL`.

We have a table called `customer_table`.

| cust_id | cust_name |
| ------- | --------- |
| 1       | Ali       |
| 2       | Khan      |
| 3       | Jan       |
| 4       | Hameed    |

And we have another table called `payment_table`.

| P_id | P_mode    | cust_id |
| ---- | --------- | ------- |
| 1    | Credit    | 1       |
| 2    | Self Pay  | 2       |
| 3    | COD       | 3       |
| 4    | Different | 5       |

#### **Example**

It will give us a resulting table like this:

| cust_id | cust_name | P_mode   |
| ------- | --------- | -------- |
| 1       | Ali       | Credit   |
| 2       | Khan      | Self Pay |
| 3       | Jan       | COD      |
| 4       | Hameed    | NULL     |

As there is no payment record for the customer with ID 4, the payment columns will contain `NULL`. However, all the records from the left table are returned, while only matching records from the right table are included.

#### **Syntax**

```sql
SELECT column_name(s)
FROM TableA
LEFT JOIN TableB
ON TableA.column_name = TableB.column_name;
```

We can also reverse the order of the columns in the JOIN condition. For example:

```sql
ON p.customer_id = c.customer_id
```

Both conditions are correct because equality works in either direction.

### **3. RIGHT JOIN**

- It gives us all the records from the right table and only the matching records from the left table.
- It is also called `RIGHT OUTER JOIN`.
- If there is no matching record in the left table, its columns will contain `NULL`.

#### **Example**

We have a table called `customer_table`.

| cust_id | cust_name |
| ------- | --------- |
| 1       | Ali       |
| 2       | Khan      |
| 3       | Jan       |
| 4       | Hameed    |

And we have another table called `payment_table`.

| P_id | P_mode    | cust_id |
| ---- | --------- | ------- |
| 1    | Credit    | 1       |
| 2    | Self Pay  | 2       |
| 3    | COD       | 3       |
| 4    | Different | 5       |

In RIGHT OUTER JOIN, it will give us all the records from the right table and only matching records from the left table, like this:

| Customer cust_id | cust_name | P_id | P_mode    | Payment cust_id |
| ---------------- | --------- | ---- | --------- | --------------- |
| 1                | Ali       | 1    | Credit    | 1               |
| 2                | Khan      | 2    | Self Pay  | 2               |
| 3                | Jan       | 3    | COD       | 3               |
| NULL             | NULL      | 4    | Different | 5               |

#### **Syntax**

```sql
SELECT column_name(s)
FROM TableA
RIGHT JOIN TableB
ON TableA.column_name = TableB.column_name;
```

### **4. FULL JOIN**

- It gives us both matching and non-matching records from both tables.
- It combines all records from the left and right tables.
- If there is no matching record, the missing columns will contain `NULL`.
- It is also called `FULL OUTER JOIN`.

It will give us all the records from both tables.

| Customer cust_id | cust_name | P_id | P_mode    | Payment cust_id |
| ---------------- | --------- | ---- | --------- | --------------- |
| 1                | Ali       | 1    | Credit    | 1               |
| 2                | Khan      | 2    | Self Pay  | 2               |
| 3                | Jan       | 3    | COD       | 3               |
| 4                | Hameed    | NULL | NULL      | NULL            |
| NULL             | NULL      | 4    | Different | 5               |

#### **Syntax**

```sql
SELECT column_name(s)
FROM TableA
FULL OUTER JOIN TableB
ON TableA.column_name = TableB.column_name;
```

## **Explanation**

- **INNER JOIN:** Returns only matching records from both tables.
- **LEFT JOIN:** Returns all records from the left table and matching records from the right table.
- **RIGHT JOIN:** Returns all records from the right table and matching records from the left table.
- **FULL JOIN:** Returns all records from both tables, whether they match or not.

**Important:** In your examples, the customer with ID 4 and the payment with customer ID 5 are unmatched records. These help demonstrate the differences between the four JOIN types.

## **Output (if any)**

The results are shown in the example tables above.

## **Common Mistakes**

- Confusing LEFT JOIN with RIGHT JOIN.
- Thinking INNER JOIN returns all records.
- Forgetting that unmatched columns contain `NULL` in outer joins.
- Writing `= NULL` instead of `IS NULL`.
- Forgetting the `ON` condition.
- Confusing the order of tables with the order of columns in the JOIN condition.

## **Short Exam Notes (very concise revision points)**

- JOIN = Combine data from multiple tables.
- INNER JOIN = Only matching records.
- LEFT JOIN = All left + matching right.
- RIGHT JOIN = All right + matching left.
- FULL JOIN = All records from both tables.
- LEFT OUTER JOIN = LEFT JOIN.
- RIGHT OUTER JOIN = RIGHT JOIN.
- FULL OUTER JOIN = FULL JOIN.
- NULL = Missing or unknown value.
- `IS NULL` = Checks for NULL values.
- `ON` = Specifies the matching condition.
