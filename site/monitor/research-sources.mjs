// Only fixed first-party news pages can be read or used as science destinations.
// The UI receives a verified publisher ID. Nothing here contains a private binding.
export const institutes={
 deepmind:{label:'Google DeepMind',feed:'https://deepmind.google/blog/rss.xml',interval:5,offset:3,article:/^https:\/\/deepmind\.google\/blog\/[a-z0-9-]+\/$/},
 mit:{label:'MIT',feed:'https://news.mit.edu/rss/topic/artificial-intelligence2',interval:10,offset:0,article:/^https:\/\/news\.mit\.edu\/20\d\d\/[a-z0-9-]+\/?$/},
 nasa:{label:'NASA',feed:'https://science.nasa.gov/feed/',interval:10,offset:5,article:/^https:\/\/science\.nasa\.gov\/(?:[a-z0-9-]+\/){1,7}[a-z0-9-]+\/$/},
 msr:{label:'Microsoft Research',feed:'https://www.microsoft.com/en-us/research/feed/',interval:10,offset:9,article:/^https:\/\/www\.microsoft\.com\/en-us\/research\/blog\/[a-z0-9-]+\/$/}
}
export function instituteFor(url){
 if(typeof url!=='string'||url.length>500||/[\x00-\x20\\]/.test(url))return
 return Object.keys(institutes).find(org=>institutes[org].article.test(url))
}
