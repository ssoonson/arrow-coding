// 단계 데이터. 좌표는 [행, 열], 0부터 센다.
// cards: 카드 함에 나오는 카드 (U 위, R 오른쪽, D 아래, L 왼쪽, x2·x3·x4 반복)
// max: 코드 줄에 놓을 수 있는 최대 카드 수
// 최소 카드 수(별 3개 기준)는 app.js가 길 찾기로 자동 계산한다.
window.LEVELS = [
  { id: 1, village: 'meadow', size: 3, start: [1, 0], home: [1, 1], cards: ['R'], max: 3,
    goal: '오른쪽 카드 한 장으로 집에 가요' },
  { id: 2, village: 'meadow', size: 3, start: [1, 0], home: [1, 2], cards: ['R'], max: 4,
    goal: '오른쪽으로 두 칸 가요' },
  { id: 3, village: 'meadow', size: 4, start: [0, 1], home: [3, 1], cards: ['D'], max: 5,
    goal: '이번엔 아래로 가요' },
  { id: 4, village: 'meadow', size: 4, start: [0, 0], home: [2, 2], cards: ['R', 'D'], max: 6,
    goal: '오른쪽과 아래를 섞어 봐요' },
  { id: 5, village: 'meadow', size: 5, start: [3, 3], home: [1, 1], cards: ['U', 'R', 'D', 'L'], max: 6,
    goal: '네 방향 카드를 모두 써 봐요' },
  { id: 6, village: 'forest', size: 5, start: [0, 0], home: [2, 3], cards: ['U', 'R', 'D', 'L'], max: 7,
    trees: [[0, 2], [1, 1], [1, 2], [3, 2], [4, 0]],
    goal: '나무를 피해서 집에 가요' },
  { id: 7, village: 'forest', size: 5, start: [3, 0], home: [0, 3], cards: ['U', 'R', 'D', 'L'], max: 8,
    trees: [[2, 0], [1, 1], [2, 3], [4, 4]], stars: [[3, 2], [1, 2]],
    goal: '별을 모두 줍고 집에 가요' },
  { id: 8, village: 'forest', size: 5, start: [2, 0], home: [2, 4], cards: ['U', 'R', 'D', 'L'], max: 9,
    trees: [[2, 2], [1, 2], [4, 1], [4, 2]], rocks: [[0, 0]],
    goal: '길이 두 개! 더 짧은 길을 찾아요' },
  { id: 9, village: 'beach', size: 6, start: [2, 1], home: [2, 4], cards: ['R', 'x2', 'x3'], max: 3,
    goal: '반복 카드 등장! 오른쪽 카드 뒤에 붙여 봐요' },
  { id: 10, village: 'beach', size: 6, start: [5, 0], home: [1, 4], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 6,
    rocks: [[3, 2], [0, 5]],
    goal: '×4 카드로 멀리 가요' },
  { id: 11, village: 'beach', size: 6, start: [0, 0], home: [4, 4], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 4,
    rocks: [[2, 2], [5, 5]],
    goal: '카드가 4장뿐! 반복 카드를 꼭 써요' },
  { id: 12, village: 'beach', size: 6, start: [5, 0], home: [2, 3], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 8,
    rocks: [[4, 0], [5, 2], [3, 1], [4, 3], [2, 2], [3, 4], [1, 3], [2, 4], [5, 3], [2, 1]],
    goal: '계단 길! 반복 카드가 도움이 될까요?' },
  { id: 13, village: 'beach', size: 7, start: [6, 0], home: [0, 4], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 8,
    trees: [[6, 1], [5, 1], [4, 1], [3, 1], [2, 2], [2, 3], [1, 5], [0, 3], [3, 5], [4, 4]],
    goal: '반복 카드로 야자나무를 피해 가요' },
  { id: 14, village: 'beach', size: 7, start: [6, 1], home: [1, 5], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 7,
    trees: [[5, 1], [3, 3], [2, 2], [4, 6]], stars: [[6, 3], [3, 5]],
    goal: '반복 카드로 별을 모두 줍고 집에 가요' },
  { id: 15, village: 'beach', size: 7, start: [0, 0], home: [5, 6], cards: ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'], max: 9,
    trees: [[2, 2], [3, 3], [4, 4], [2, 5], [1, 1]], rocks: [[6, 0], [5, 5]], stars: [[0, 4], [4, 6]],
    goal: '마지막 도전! 배운 것을 모두 써 봐요' }
];

window.VILLAGES = {
  meadow: { name: '풀밭 마을' },
  forest: { name: '숲속 마을' },
  beach: { name: '바닷가 마을' }
};
