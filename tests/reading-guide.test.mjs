import { test } from "node:test";
import assert from "node:assert/strict";
import { LESSONS, TRACKS, lessonFromHash, readLearningProgress } from "../lib/curriculum.ts";
import { books, paths, readings, bookSource, byId, sourceCount } from "../lib/reading-guide.ts";
import { searchKnowledge } from "../lib/knowledge-search.ts";
import { createChatMessages } from "../lib/ai.ts";

test("reading lists, routes and sources resolve to actual lessons and public HTTPS links", () => {
  assert.ok(books.length >= 14 && paths.length >= 7 && sourceCount >= 85);
  for (const entry of [...books,...paths]) {
    assert.equal(new Set(entry.ids).size,entry.ids.length);
    for (const id of entry.ids) assert.ok(lessonFromHash("#learn/"+id),id);
  }
  for (const book of books) {
    assert.ok(bookSource(book)?.url,book.title);
    assert.ok(searchKnowledge(book.title,Infinity).some(row => row.lessonId === book.ids[0]),book.title);
  }
  for (const lesson of LESSONS) {
    assert.ok(lesson.track in TRACKS);
    assert.match(lesson.id,/^[a-z0-9-]+$/);
    for (const source of readings(lesson)) {
      const url = new URL(source.url);
      assert.equal(url.protocol,"https:");
      assert.ok(!url.username && !url.password && source.title.trim());
    }
    assert.equal(new Set(lesson.options).size,lesson.options.length);
    assert.ok(lesson.explanation && lesson.task);
    if (lesson.level) {
      assert.ok(lesson.keywords.length && lesson.sections.length >= 3,lesson.id);
      assert.match(lesson.caseStudy.calculation,/\d/);
    }
  }
});

test("new topics preserve existing passed answers and ignore unknown or incorrect entries", () => {
  const previous = { cash:1, reserve:2, "gross-margin":byId.get("gross-margin").answer };
  assert.deepEqual(readLearningProgress({...previous,invalid:0,"base-rates":-1}),previous);
});

test("author, Chinese question, acronym and book searches find relevant lessons beyond the old three results", () => {
  for (const [q,id] of [["格雷厄姆","value-margin-of-safety"],["巴菲特如何算股东盈余","buffett-owner-earnings"],
    ["ROIC","incremental-return-reinvestment"],["提前还贷","debt-prepay"],["心理账户","mental-accounts"],
    ["黄金溢价","gold-premium"],["纳指跟踪误差","tracking-difference"],["大A","benchmark-map"]]) {
    assert.equal(searchKnowledge(q)[0]?.lessonId,id,q);
  }
  assert.ok(searchKnowledge("黄金",12).length > 3);
  assert.equal(searchKnowledge("黄金").length,3);
});

test("AI excerpts carry the case assumptions, arithmetic, falsifier and a separate publisher citation", () => {
  const study = byId.get("value-margin-of-safety").caseStudy;
  const content = createChatMessages({question:"聪明的投资者",notes:"",history:[],includeSiteData:false,siteContext:"PRIVATE"})[1].content;
  for (const part of [study.evidence,study.calculation,study.falsifier,"HarperCollins","1992.html"]) assert.ok(content.includes(part),part);
  assert.ok(!content.includes("PRIVATE"));
});
