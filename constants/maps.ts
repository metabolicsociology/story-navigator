export const MAP_URLS: Record<string, string> = {
  history: 'https://metabolicsociology.github.io/project-yato/yato-history/',
  geology: 'https://metabolicsociology.github.io/project-yato/miura-geology/',
  'geology-quarries': 'https://metabolicsociology.github.io/project-yato/miura-geology/',
};

export function mapUrlForStory(story: any) {
  return MAP_URLS[story.group] || MAP_URLS.history;
}

export function tabForStory(story: any): 'history' | 'geology' {
  return mapUrlForStory(story) === MAP_URLS.geology ? 'geology' : 'history';
}