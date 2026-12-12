---
id: c6273fc7-2d7d-47ae-8897-07d3cd513c86
title: SQL Constraints and Transaction Control in Oracle
slug: lecture-11
semesterId: semester-4
subjectId: semester-4/database-administration
type: lecture-notes
description: Understanding SQL constraints in Oracle AI Database 26ai, including CHECK, UNIQUE, PRIMARY KEY, FOREIGN KEY, and NOT NULL constraints, parent-child relationships, ON DELETE CASCADE and SET NULL, constraint management using ALTER TABLE, transaction control with COMMIT, ROLLBACK and SAVEPOINT, and table recovery using FLASHBACK and PURGE
lectureLabel: Lecture 11
lectureNumber: 11
lectureDate: 2026-11-21
order: 11
language: en
tags: []
status: published
---

# **SQL Constraints**

## **Definition**

SQL Constraints are rules defined on database tables or columns to control the type of data that can be stored in a table.

Constraints are enforced automatically by the database. If an INSERT or UPDATE statement violates a constraint, Oracle rejects the operation and returns an error.

**Main purpose:** To maintain data integrity, accuracy, and consistency in a database.

## **Key Points**

### **1. Why Do We Need Constraints?**

Constraints are important because they:

- **Protect data integrity:** Ensure that stored data is accurate and valid.
- **Prevent invalid data:** Stop users from entering values that violate defined rules.
- **Prevent incomplete data:** Require important information to be provided.
- **Maintain consistency:** Ensure that data follows the same rules across the database.
- **Maintain relationships:** Ensure that related records in different tables remain valid.
- **Provide security at the data level:** Enforce rules regardless of which application or user inserts or updates the data.

### **2. Real-World Examples**

| Rule          | Explanation                           |
| ------------- | ------------------------------------- |
| Student age   | Must be between 16 and 60.            |
| Student ID    | Must be unique for every student.     |
| Student email | Cannot be duplicated.                 |
| Student name  | Cannot be NULL if required.           |
| Department ID | Must refer to an existing department. |

### **3. Types of SQL Constraints**

Oracle supports several important constraints:

| Constraint    | Purpose                                               |
| ------------- | ----------------------------------------------------- |
| `CHECK`       | Ensures values satisfy a specific condition.          |
| `UNIQUE`      | Prevents duplicate values.                            |
| `PRIMARY KEY` | Uniquely identifies each row and does not allow NULL. |
| `FOREIGN KEY` | Maintains relationships between tables.               |
| `NOT NULL`    | Prevents a column from containing NULL values.        |

### **4. Parent and Child Tables**

A parent-child relationship connects two tables using a primary key and a foreign key.

For example:

- `DEPARTMENTS` is the parent table.
- `STUDENTS` is the child table.
- `DEPT_ID` is the primary key in `DEPARTMENTS`.
- `DEPT_ID` is the foreign key in `STUDENTS`.

**Relationship:** One department can have many students, but each student can reference one department.

![Referential integrity in DBMS - Scaler Topics](https://images.openai.com/static-rsc-4/GO765htx0cZVmrxULsysdqnl312xN8uGZRzcu5e528wnvoeW4dJRz2Sv2fHj2_0sxa2LIV1WjHKF0NZjlr_ONgDvJS9i-6vEdqNlaN8WllsXRk_0YNi8y0nK7s9h9-qR1LCjE4ppsUzfbWyhUJZr3HzFBqm3-k97Toz9TqFymaI?purpose=inline)

## **Example / Code**

### **1. Creating a Parent Table**

```sql
CREATE TABLE departments (
    dept_id NUMBER(4),
    dept_name VARCHAR2(50) NOT NULL,

    CONSTRAINT pk_departments
    PRIMARY KEY (dept_id),

    CONSTRAINT uq_dept_name
    UNIQUE (dept_name)
);
```

### **2. Inserting Sample Departments**

```sql
INSERT INTO departments
VALUES (10, 'Information Technology');

INSERT INTO departments
VALUES (20, 'Computer Science');

INSERT INTO departments
VALUES (30, 'Business Administration');

COMMIT;

SELECT * FROM departments;
```

### **3. CHECK Constraint**

```sql
CREATE TABLE check_demo (
    student_id NUMBER,
    age NUMBER(3),

    CONSTRAINT chk_age
    CHECK (age BETWEEN 16 AND 60)
);

INSERT INTO check_demo VALUES (1, 22);

-- Rejected because age is below 16
INSERT INTO check_demo VALUES (2, 12);
```

### **4. UNIQUE Constraint**

```sql
CREATE TABLE email_demo (
    student_id NUMBER,
    email VARCHAR2(100),

    CONSTRAINT uq_student_email
    UNIQUE (email)
);

INSERT INTO email_demo
VALUES (1, 'ali@example.com');

INSERT INTO email_demo
VALUES (2, 'sara@example.com');
```

### **5. PRIMARY KEY Constraint**

```sql
CREATE TABLE departments_demo (
    dept_id NUMBER(4),
    dept_name VARCHAR2(50),

    CONSTRAINT pk_dept_demo
    PRIMARY KEY (dept_id)
);

INSERT INTO departments_demo
VALUES (10, 'IT');

-- Rejected: duplicate primary key
INSERT INTO departments_demo
VALUES (10, 'Networks');
```

### **6. FOREIGN KEY Constraint**

```sql
CREATE TABLE students (
    student_id NUMBER(8),
    full_name VARCHAR2(80) NOT NULL,
    age NUMBER(3),
    email VARCHAR2(100),
    dept_id NUMBER(4),

    CONSTRAINT pk_students
    PRIMARY KEY (student_id),

    CONSTRAINT uq_students_email
    UNIQUE (email),

    CONSTRAINT chk_students_age
    CHECK (age BETWEEN 16 AND 60),

    CONSTRAINT fk_students_dept
    FOREIGN KEY (dept_id)
    REFERENCES departments(dept_id)
);
```

### **7. Inserting Valid Student Records**

```sql
INSERT INTO students VALUES
(1001, 'Ali Ahmad', 22, 'ali@kardan.edu.af', 10);

INSERT INTO students VALUES
(1002, 'Sara Hamidi', 24, 'sara@kardan.edu.af', 20);

INSERT INTO students VALUES
(1003, 'Omar Khan', 20, 'omar@kardan.edu.af', 10);

COMMIT;

SELECT * FROM students;
```

### **8. ON DELETE CASCADE**

```sql
CONSTRAINT fk_students_dept
FOREIGN KEY (dept_id)
REFERENCES departments(dept_id)
ON DELETE CASCADE
```

### **9. ON DELETE SET NULL**

```sql
CONSTRAINT fk_students_dept
FOREIGN KEY (dept_id)
REFERENCES departments(dept_id)
ON DELETE SET NULL
```

### **10. Managing Constraints Using ALTER TABLE**

**Add a constraint:**

```sql
ALTER TABLE students
ADD CONSTRAINT chk_student_age
CHECK (age BETWEEN 16 AND 60);
```

**Disable a constraint:**

```sql
ALTER TABLE students
DISABLE CONSTRAINT chk_student_age;
```

**Enable a constraint:**

```sql
ALTER TABLE students
ENABLE CONSTRAINT chk_student_age;
```

**Drop a constraint:**

```sql
ALTER TABLE students
DROP CONSTRAINT chk_student_age;
```

### **11. Inspecting Constraints in Oracle**

```sql
SELECT constraint_name,
       constraint_type,
       table_name,
       status
FROM user_constraints
WHERE table_name IN ('DEPARTMENTS', 'STUDENTS')
ORDER BY table_name, constraint_type;
```

To see which columns are involved:

```sql
SELECT constraint_name, column_name
FROM user_cons_columns
WHERE table_name = 'STUDENTS';
```

## **Explanation**

### **1. Understanding the Five Main Constraints**

**CHECK**

Checks whether a value satisfies a specified condition.

Example:

```sql
CHECK (age BETWEEN 16 AND 60)
```

- Accepts age 16.
- Accepts age 25.
- Accepts age 60.
- Rejects age 12.
- Rejects age 65.

Important: A CHECK constraint accepts NULL because NULL represents an unknown value. Use `NOT NULL` if NULL must also be prevented.

**UNIQUE**

Ensures that values in a column or combination of columns are not duplicated.

Example:

```sql
CONSTRAINT uq_student_email UNIQUE (email)
```

- Two students cannot have the same non-NULL email.
- Oracle UNIQUE constraints allow NULL values.
- Use `NOT NULL` if an email must be provided.

A composite UNIQUE constraint checks the combination of multiple columns rather than each column independently.

**PRIMARY KEY**

Uniquely identifies every record in a table.

Example:

```sql
CONSTRAINT pk_students PRIMARY KEY (student_id)
```

Important characteristics:

- Does not allow duplicate values.
- Does not allow NULL values.
- A table can have only one primary key.
- A primary key can consist of one or multiple columns.
- It provides both UNIQUE and NOT NULL behavior.

**FOREIGN KEY**

Connects a child table to a parent table.

Example:

```sql
FOREIGN KEY (dept_id)
REFERENCES departments(dept_id)
```

This means the department ID entered in the STUDENTS table must already exist in the DEPARTMENTS table.

For example:

| Student | dept_id | Result   |
| ------- | ------- | -------- |
| Ali     | 10      | Accepted |
| Sara    | 20      | Accepted |
| Omar    | 99      | Rejected |

Department 99 does not exist in the parent table.

A foreign key can contain NULL unless the column also has a NOT NULL constraint.

**NOT NULL**

Ensures that a column must contain a value.

Example:

```sql
full_name VARCHAR2(80) NOT NULL
```

A student cannot be inserted without providing a full name.

### **2. Understanding Parent–Child Relationships**

The relationship in our example is:

- Parent: `DEPARTMENTS`
- Child: `STUDENTS`

A department must exist before a student can reference it.

By default, Oracle does not allow deleting a parent record if child records still reference it.

For example:

```sql
DELETE FROM departments
WHERE dept_id = 10;
```

If students still reference department 10, Oracle rejects the deletion with:

`ORA-02292: integrity constraint violated - child record found`

### **3. Understanding ON DELETE Rules**

There are two important deletion rules:

**ON DELETE CASCADE**

Automatically deletes child records when their parent record is deleted.

Example:

If department 10 is deleted, all students belonging to department 10 are also deleted.

**ON DELETE SET NULL**

Keeps child records but changes their foreign key values to NULL.

Example:

If department 20 is deleted, its students remain in the STUDENTS table, but their `dept_id` becomes NULL.

The foreign key column must allow NULL values.

### **4. Managing Constraints**

Constraints can be managed even after creating a table using `ALTER TABLE`.

| Command              | Purpose                                      |
| -------------------- | -------------------------------------------- |
| `ADD CONSTRAINT`     | Adds a new constraint.                       |
| `DISABLE CONSTRAINT` | Temporarily stops enforcing a constraint.    |
| `ENABLE CONSTRAINT`  | Enables a constraint again.                  |
| `DROP CONSTRAINT`    | Permanently removes a constraint definition. |

When enabling a constraint, existing data must satisfy it unless you use Oracle's `ENABLE NOVALIDATE` option.

### **5. Oracle Data Dictionary Views**

Oracle provides special views to inspect database information.

| View                | Purpose                                          |
| ------------------- | ------------------------------------------------ |
| `USER_CONSTRAINTS`  | Shows constraints belonging to the current user. |
| `USER_CONS_COLUMNS` | Shows columns associated with constraints.       |

**Constraint type codes:**

| Code | Meaning           |
| ---- | ----------------- |
| P    | Primary Key       |
| R    | Foreign Key       |
| U    | Unique            |
| C    | Check or NOT NULL |

### **6. Understanding SQL Transactions**

A transaction is a logical unit of database operations.

Oracle provides transaction-control commands to manage changes.

| Command                 | Purpose                                          |
| ----------------------- | ------------------------------------------------ |
| `COMMIT`                | Permanently saves pending changes.               |
| `ROLLBACK`              | Undoes all uncommitted changes.                  |
| `SAVEPOINT`             | Creates a named point within a transaction.      |
| `ROLLBACK TO SAVEPOINT` | Undoes changes made after a specified savepoint. |

**Important distinction:**

- `COMMIT` ends the current transaction.
- Full `ROLLBACK` ends the current transaction.
- `ROLLBACK TO SAVEPOINT` does not end the transaction.

### **7. Understanding SAVEPOINT**

A SAVEPOINT allows you to undo only part of a transaction instead of undoing everything.

Example:

```sql
INSERT INTO students VALUES
(2001, 'Nadia Rahimi', 21,
 'nadia@kardan.edu.af', 10);

SAVEPOINT after_first;

INSERT INTO students VALUES
(2002, 'Farid Noor', 23,
 'farid@kardan.edu.af', 20);

ROLLBACK TO after_first;

COMMIT;
```

**Step-by-step explanation:**

1. Insert Nadia into the STUDENTS table.
2. Create a savepoint named `after_first`.
3. Insert Farid into the STUDENTS table.
4. Roll back to `after_first`.
5. Farid's insertion is undone.
6. Nadia's insertion remains pending.
7. COMMIT permanently saves Nadia's insertion.

**Multiple SAVEPOINTs**

You can create multiple savepoints in one transaction.

```sql
INSERT INTO students VALUES
(3001, 'Student A', 22, 'a@kardan.edu.af', 10);

SAVEPOINT sp_one;

INSERT INTO students VALUES
(3002, 'Student B', 23, 'b@kardan.edu.af', 20);

SAVEPOINT sp_two;

INSERT INTO students VALUES
(3003, 'Student C', 24, 'c@kardan.edu.af', 10);

ROLLBACK TO sp_one;
```

After executing `ROLLBACK TO sp_one`:

- Student A's insertion remains pending.
- Student B's insertion is undone.
- Student C's insertion is undone.
- Savepoints created after `sp_one` are erased.
- The transaction remains active.

### **8. Difference Between DDL and DML**

This is an important Oracle database rule.

| DDL                                      | DML                               |
| ---------------------------------------- | --------------------------------- |
| Data Definition Language                 | Data Manipulation Language        |
| Defines database structures.             | Manipulates table data.           |
| Examples: CREATE, ALTER, DROP, TRUNCATE. | Examples: INSERT, UPDATE, DELETE. |
| Causes implicit commits in Oracle.       | Can be rolled back before COMMIT. |

**Important:** Oracle implicitly commits before executing a DDL statement and after successful execution. Therefore, completed DDL operations cannot be undone using ROLLBACK.

### **9. DROP TABLE, Recycle Bin and PURGE**

**DROP TABLE**

Removes a table. When the recycle bin is enabled, the dropped table can usually be recovered.

```sql
DROP TABLE check_demo;
```

To inspect dropped objects:

```sql
SELECT object_name, original_name, type
FROM user_recyclebin;
```

**FLASHBACK TABLE**

Restores a dropped table from the recycle bin.

```sql
FLASHBACK TABLE check_demo
TO BEFORE DROP;
```

**DROP TABLE ... PURGE**

Permanently drops a table without placing it in the recycle bin.

```sql
DROP TABLE check_demo PURGE;
```

A purged table cannot be restored using FLASHBACK TABLE.

**PURGE commands**

```sql
-- Permanently remove one dropped table
PURGE TABLE email_demo;

-- Empty the current user's recycle bin
PURGE RECYCLEBIN;

-- Empty the database-wide recycle bin
PURGE DBA_RECYCLEBIN;
```

The last command requires appropriate DBA privileges.

**CASCADE CONSTRAINTS**

If a parent table is referenced by foreign keys, Oracle normally prevents dropping it.

You can remove the table and its referencing constraints using:

```sql
DROP TABLE departments
CASCADE CONSTRAINTS PURGE;
```

This removes the table, drops referential constraints that reference it, and purges the table.

## **Output (if any)**

### **1. Expected Results of Constraint Tests**

| Operation                    | Expected result | Oracle error |
| ---------------------------- | --------------- | ------------ |
| Insert duplicate student ID  | Rejected        | ORA-00001    |
| Insert duplicate email       | Rejected        | ORA-00001    |
| Insert age = 12              | Rejected        | ORA-02290    |
| Insert department ID = 99    | Rejected        | ORA-02291    |
| Delete referenced department | Rejected        | ORA-02292    |
| Drop referenced parent table | Rejected        | ORA-02449    |

### **2. Expected Results of SAVEPOINT**

For the following operations:

```sql
INSERT INTO students VALUES
(2001, 'Nadia Rahimi', 21, 'nadia@kardan.edu.af', 10);

SAVEPOINT sp1;

INSERT INTO students VALUES
(2002, 'Farid Noor', 23, 'farid@kardan.edu.af', 20);

ROLLBACK TO sp1;

COMMIT;
```

Expected result:

| Student      | Result |
| ------------ | ------ |
| Nadia Rahimi | Saved  |
| Farid Noor   | Undone |

## **Common Mistakes**

1. **Thinking UNIQUE and PRIMARY KEY are identical:** UNIQUE allows NULL values in Oracle, whereas PRIMARY KEY does not.

2. **Thinking CHECK prevents NULL:** CHECK accepts UNKNOWN conditions, including NULL. Use NOT NULL when a value is mandatory.

3. **Inserting a child record before its parent:** A foreign key requires the referenced parent key to exist.

4. **Deleting a referenced parent record:** Oracle rejects this by default unless an appropriate ON DELETE rule is defined.

5. **Using ON DELETE SET NULL on a NOT NULL column:** This causes a conflict because Oracle cannot set the foreign key to NULL.

6. **Thinking ROLLBACK can undo CREATE TABLE:** DDL statements cause implicit commits in Oracle.

7. **Thinking ROLLBACK TO SAVEPOINT ends a transaction:** It only undoes changes after the specified savepoint.

8. **Thinking PURGE and DROP are identical:** DROP may allow recovery through the recycle bin, while PURGE permanently removes the object.

9. **Using duplicate constraint names:** Constraint names must be unique within the relevant schema.

10. **Forgetting to COMMIT:** DML changes remain uncommitted until COMMIT is executed.

## **Short Exam Notes (very concise revision points)**

- **Constraint:** A database rule that prevents invalid data.
- **Purpose:** Maintain data integrity, accuracy and consistency.
- **CHECK:** Validates a condition.
- **UNIQUE:** Prevents duplicate values; Oracle allows NULL.
- **PRIMARY KEY:** Unique + NOT NULL; one per table.
- **FOREIGN KEY:** Connects parent and child tables.
- **NOT NULL:** Prevents NULL values.
- **Parent table:** Referenced table.
- **Child table:** Contains the foreign key.
- **ON DELETE CASCADE:** Deletes matching child records.
- **ON DELETE SET NULL:** Keeps child records and sets FK to NULL.
- **ALTER TABLE:** Adds, disables, enables or drops constraints.
- **USER\*\***\_\***\*CONSTRAINTS:** Displays constraint information.
- **USER\*\***_\***\*CONS\*\***_\***\*COLUMNS:** Displays columns involved in constraints.
- **COMMIT:** Permanently saves changes.
- **ROLLBACK:** Undoes uncommitted changes.
- **SAVEPOINT:** Marks a position in a transaction.
- **ROLLBACK TO:** Undoes changes after a savepoint.
- **DDL:** CREATE, ALTER, DROP, TRUNCATE.
- **DML:** INSERT, UPDATE, DELETE.
- **DROP:** Removes a table; may allow recovery.
- **FLASHBACK:** Restores a dropped table.
- **PURGE:** Permanently removes a dropped object.
- **CASCADE CONSTRAINTS:** Removes referencing foreign key constraints.

**Important Oracle error codes to memorize:**

| Error     | Meaning                                        |
| --------- | ---------------------------------------------- |
| ORA-00001 | Unique constraint violated                     |
| ORA-02290 | Check constraint violated                      |
| ORA-02291 | Parent key not found                           |
| ORA-02292 | Child record found                             |
| ORA-02449 | Unique/primary keys referenced by foreign keys |
