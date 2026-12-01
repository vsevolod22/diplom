export interface HelpCenterFaq {
  // Стабильный идентификатор FAQ-пункта.
  id: string;
  // Текст вопроса, уже подготовленный для рендера.
  question: string;
  // Текст ответа, уже подготовленный для рендера.
  answer: string;
}

export interface HelpCenterFaqTopicGroup {
  // Стабильный идентификатор группы FAQ.
  id: string;
  // Заголовок группы FAQ.
  title: string;
  // Список пунктов внутри группы.
  items: HelpCenterFaq[];
}
