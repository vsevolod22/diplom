---
layout: home

hero:
  name: Autobrief Docs
  text: 'Где что лежит в проекте'
  tagline: 'Документация по структуре проекта: с каких файлов начинать, где искать нужный экран или модуль и куда идти за архитектурой, рецептами и справкой.'
  actions:
    - theme: brand
      text: С чего начать
      link: /guide/
    - theme: alt
      text: Описание архитектуры
      link: /architecture/overview
    - theme: alt
      text: По порядку по модулям
      link: /features/meetings

features:
  - title: 'С чего начать'
    details: 'Для первого прохода обычно хватает цепочки `src/main.tsx -> src/app -> src/pages -> src/features -> src/shared`.'
  - title: 'Как устроен handbook'
    details: 'В `Guide` собраны стартовые страницы, в `Architecture` — системные правила, в `Features` — продуктовые зоны, в `Cookbook` — типовые изменения, в `Reference` — справочные материалы.'
  - title: 'Как искать место для правки'
    details: 'Сначала найдите экран, маршрут или модуль, где видно изменение. Внутренние модули и `shared` обычно нужны уже после этого.'
---
