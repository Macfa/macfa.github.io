---
title: C로 구현한 원형 큐
aliases:
  - 원형 큐
  - 환형 큐
  - circular_queue
date: "2026-12-03"
summary: 배열과 나머지 연산으로 front·rear를 순환시키는 원형 큐를 구현하고, 요세푸스 문제로 동작을 확인합니다.
tags:
  - c
  - data-structure
  - queue
sample: false
---

## 대응하는 소스

- `data_structure/queue/queue.h`
- `data_structure/queue/queue.c`


## TL;DR

원형 큐는 고정 크기 배열의 끝과 처음을 이어 붙인 것처럼 사용하는 큐다.

`front`와 `rear`를 `% MAX_QUEUE_SIZE`로 순환시켜 빈 공간을 재사용한다.

`front == rear`이면 비어 있고, `(rear + 1) % SIZE == front`이면 가득 찬 것이다.

이 구분을 위해 한 칸은 항상 비워 둔다. 크기 10인 배열에는 최대 9개만 들어간다.


## 개요

선형 큐는 데이터를 빼도 `front`가 앞으로만 이동하기 때문에, 앞쪽 빈 공간을 다시 쓸 수 없다.
원형 큐는 인덱스가 배열 끝에 도달하면 다시 0으로 돌아가게 하여 이 문제를 해결한다.


## 구조와 동작 원리

```c
#define MAX_QUEUE_SIZE 10

typedef struct {
    int rear;
    int front;
    int data[MAX_QUEUE_SIZE];
} Queue;
```

- `front`: 마지막으로 꺼낸 위치. 실제 첫 데이터는 `front + 1`에 있다.
- `rear`: 마지막으로 넣은 위치.

삽입은 `rear`를 한 칸 이동한 뒤 저장하고, 삭제는 `front`를 한 칸 이동한 뒤 읽는다.

### 배열 안의 모습

빈 큐에 `11`, `22`, `33`을 넣은 상태다. (`front = 0`, `rear = 3`)

| 인덱스 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| data | | 11 | 22 | 33 | | | | | | |
| 위치 | front | | | rear | | | | | | |

삽입과 삭제를 반복해서 `rear`가 배열 끝을 넘어간 상태다. (`front = 7`, `rear = 2`)

| 인덱스 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| data | 66 | 77 | 88 | | | | | | 44 | 55 |
| 위치 | | | rear | | | | | front | | |

`rear`가 9에서 다음 칸으로 갈 때 `(9 + 1) % 10 = 0`이 되어 0번 칸으로 돌아온다.
데이터는 `8 → 9 → 0 → 1 → 2` 순서로 이어져 있고, 꺼낼 때도 이 순서를 따른다.

### 빈 상태와 가득 찬 상태

| 상태 | 조건 |
| --- | --- |
| 비어 있음 | `front == rear` |
| 가득 참 | `(rear + 1) % MAX_QUEUE_SIZE == front` |

모든 칸을 다 채우면 가득 찬 상태도 `front == rear`가 되어 빈 상태와 구분할 수 없다.
그래서 한 칸을 비워 두는 방식으로 두 상태를 구분한다.


## 응용: 요세푸스 문제

`testCircularQueue()`는 큐로 요세푸스 문제를 푼다.

1. 1부터 N까지 큐에 넣는다.
2. K-1번 동안 꺼낸 값을 다시 뒤에 넣는다. (회전)
3. K번째 값을 꺼내서 제거한다.
4. 큐가 빌 때까지 반복한다.

N = 7, K = 3으로 실행하면 한 명씩 제거될 때마다 배열 상태가 아래처럼 출력된다.
각 칸은 `|`와 탭으로 구분되며, 왼쪽부터 0번 ~ 9번 칸이다.

```text
|	|	|	|	| 4	| 5	| 6	| 7	| 1	| 2	|
| 4	| 5	|	|	|	|	|	| 7	| 1	| 2	|
| 4	| 5	| 7	| 1	|	|	|	|	|	|	|
|	|	|	| 1	| 4	| 5	|	|	|	|	|
|	|	|	|	|	|	| 1	| 4	|	|	|
|	|	|	|	|	|	|	|	|	| 4	|
|	|	|	|	|	|	|	|	|	|	|
```

제거 순서는 `3 → 6 → 2 → 7 → 5 → 1 → 4`이다.
데이터가 배열 끝을 넘어 0번 칸으로 돌아가는 모습을 확인할 수 있다.


## 주의사항

- 실제로 담을 수 있는 개수는 `MAX_QUEUE_SIZE - 1`(9개)이다. N을 10 이상으로 입력하면 `queue has fulled`가 출력되고 나머지 값은 들어가지 않는다.
- `enqueue()`는 가득 찼을 때 값을 버리고 반환값으로 실패를 알리지 않는다. 호출자는 실패 여부를 알 수 없다.
- `dequeue()`는 결과를 반환값(1/0)으로, 꺼낸 값은 포인터 인자로 돌려준다.


## 전체 코드

```bash
gcc -o circular_queue circular_queue.c
./circular_queue
```

```c
#include <stdio.h>

#define MAX_QUEUE_SIZE 10

// Circular Queue
typedef struct {
    int rear;
    int front;
    int data[MAX_QUEUE_SIZE];
} Queue;

void init_queue(Queue* que);
void enqueue(Queue* que, int data);
int dequeue(Queue* que, int* data);
int is_full(Queue* que);
int is_empty(Queue* que);
void print_queue(const Queue* que);
void testCircularQueue(void);

/**
 * @brief 큐를 초기화
 * @param queue 초기화 대상이 되는 큐
 * @return void
 */
void init_queue(Queue* que) {
    que->rear = 0;
    que->front = 0;
}

/**
 * @brief 큐에 데이터 추가
 * @param Queue* 큐의 저장된 주소
 * @param data 큐에 저장할 값
 * @return void
 */
void enqueue(Queue* que, int data) {
    if(is_full(que) == 1) {
        printf("queue has fulled\n");
        return;
    }
    que->rear = ( que->rear + 1 ) % MAX_QUEUE_SIZE;
    que->data[que->rear] = data;
}

/**
 * @brief 큐가 가득찼는지 확인
 * @param Queue* 큐의 저장주소
 * @return int
 * @retval 1 - 가득 찼음
 * @retval 0 - 여유 있음
 */
int is_full(Queue* que) {
    if(( que->rear + 1 ) % MAX_QUEUE_SIZE == que->front) {
        return 1;
    }
    return 0;
}

/**
 * @brief 큐에서 데이터 제거
 * @param Queue* 큐의 저장된 주소
 * @param data 제거된 값을 전달하기 위한 용도
 * @return int 큐에서 제거 결과
 * @retval 1 - 제거 성공
 * @retval 0 - 제거 실패
 */
int dequeue(Queue* que, int* data) {
    if(is_empty(que) == 1) {
        printf("queue has empty\n");
        return 0;
    }
    que->front = ( que->front + 1 ) % MAX_QUEUE_SIZE;
    *data = que->data[que->front];

    return 1;
}

/**
 * @brief 큐가 비어있는지 확인
 * @param Queue* 큐의 저장주소
 * @return int
 * @retval 1 - 비어있음
 * @retval 0 - 기존 요소가 있음
 */
int is_empty(Queue* que) {
    if(que->rear == que->front) {
        return 1;
    }
    return 0;
}

// 큐 전체 출력(디버깅용)
void print_queue(const Queue* que) {
    int i = 0;

    for (; i < MAX_QUEUE_SIZE; i++) {

        // 데이터가 존재하는 구간인지 확인
        if (que->front < que->rear) {
            // 일반적인 상태
            if (i > que->front && i <= que->rear)
                printf("| %d\t", que->data[i]);
            else
                printf("|\t");
        }
        else if (que->front > que->rear) {
            // rear가 한 바퀴 돌아간 상태
            if (i > que->front || i <= que->rear)
                printf("| %d\t", que->data[i]);
            else
                printf("|\t");
        }
        else {
            // front == rear → empty
            printf("|\t");
        }
    }
    printf("|\n");
}

// 요세푸스 문제
void testCircularQueue(void) {
    int target, max_size, tmp;
    Queue que;

    printf("Enter the max size : ");
    scanf("%d", &max_size);
    printf("Enter the target index : ");
    scanf("%d", &target);

    init_queue(&que);

    for (int i = 0; i < max_size; i++) {
        enqueue(&que, i+1);
    }

    while(is_empty(&que) != 1) {
        for (int i = 0; i < target-1; i++) {
            dequeue(&que, &tmp);
            enqueue(&que, tmp);
        }
        dequeue(&que, &tmp);
        print_queue(&que);
    }
}

int main(void) {
    testCircularQueue();
    return 0;
}
```


{/* ## 비고 */}
