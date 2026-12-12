---
id: 1f1704dd-d18e-4bf5-bcb5-b741a63c41d2
title: Socket Types, Pipes, Resource Monitoring, Auditing, and CPU Scheduling
slug: lecture-10
semesterId: semester-4
subjectId: semester-4/operating-system-concepts
type: lecture-notes
description: Understanding stream and datagram sockets, TCP and UDP communication, pipes in Unix systems, resource monitoring and auditing, CPU scheduling concepts, CPU and I/O burst cycles, preemptive and non-preemptive scheduling, and scheduling criteria including CPU utilization, throughput, turnaround time, and waiting time
lectureLabel: Lecture 10
lectureNumber: 10
lectureDate: 2026-11-16
order: 10
language: en
tags: []
status: published
---

## Types of socket

### 1. Stream Socket

- Those sockets which use TCP.
- TCP = Transmission control protocol
- The main difference is more reliable & connection oriented.
- Means any data is sent by tehse protocols, will be received 100%.

### 2. Datagram Socket

- Those socket which use UDP
- UDP = User Datagram Protocol
- The UDP is less/not trusted-reliable because it is connection less.
- Means any data is sent by this network do not guarantee to be received 100% data can be lost.

## Pipe

- It is a kind of communication
- it is used in unix system
- it was uni-directional only communication
- It was single way or one way only
- The output becomes the input for other process
- if a is sending data to b and b is trying again and again to read the data.
- pipe finds first two available position
- add image
- It is responsible to save the state of currently running process.
- Restore the state of new process for CPU.
- Pure-overhead: When CPU is not doing a useful task/work.

## Resource monitoring & Auditing

- It means tracking / recording the activities of resources (RAM, CPU, Network)
- See = Task-manager --> performance.
- Auditing: Checking/examining the records or activities according to the established organization (policies - rules and regulations)
- Tripwire -> sent alert

---

## CPU Scheduling

- CPU scheduling is a process that allows one process to use the CPU while another process is delayed in standby due to unavailability of any resources such as I/O etc., thus making full use off the CPU.
- CPU scheduling is the process by which the operating system decides which process or task should be executed by the CPU at any given time.
- The main function of the CPU scheduling is to ensure that whenever the CPU remains idle, the OS has tat least selected one oft the processes available in the ready to use line.
- The purpose of CPU scheduling is to make the system more efficient, faster, and fairer.
- CPU scheduling is a key part of how an operating system works.
- It decides which task or process the CPU should work on at any given time.

## Understanding the CPU I/O Burst Cycle

We have two types of bursts which are:

### 1. CPU Burst

- burst is also called bound or time.
- The Process time which is spent in CPU is called CPU burst time.

### 2. I/O Burst

- The process which spent time in using input / output resources is called I/O burst.

## Types of CPU Scheduling

### 1. Preemptive Scheduling

- It can stop and can interrupt.
- The OS has the ability to stop / interrupt a running process
- The OS has control or authority over CPU to stop running process in favor of other process.
- High priority process
- Time quantum expire.
- I/O devices.
- e.g. Round Robin

### 2. Non-preemptive

- It can not stop and can not interrupt
- The OS has no ability to stop a running process.
- The OS has no control or force over CPU.
- The process will run in CPU until end.
- Even if there is a high priority process.
- Only if a process can leave CPU if I/O is needed or completed it task.
- e.g. ATM, Printer
- e.g. FCFS

## Scheduling Criteria

### 1. CPU Utilization:

- Use or keep the CPU as busy as possible, the CPU should not be idle.
- Goal: Maximize the CPU utilization
- e.g = to have a fast and efficient system.

### 2. Throughput:

Total number of processes completed per unit of time.
Goal: Maximize the throughput.
e.g. A system with high throughput is faster then a system with low throughput.

### 3. Turnaround Time (TAT)

- The total time from submission until completion is known as turnaround time.
- Formula:
  $$
  TAT = Completion \ Time \ (CT) - Arrival \  Time \ (AT)
  $$

### 4. Waiting Time (WT)

- The time which a process spends in ready queue before going to CPU.
- Goal: Minimize the waiting or delay.
- Formula:
  $$
  WT \ (Waiting \ Time) = TAT \ (Turnaround \ Time) - BT \ (Burst \ Time)
  $$
