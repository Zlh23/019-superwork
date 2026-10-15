import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TestsTree } from '../../../src/ProjectInspector/components/TestsTree.tsx';
import { PhaseTestsTable } from '../../../src/Documents/components/PhaseTestsTable.tsx';
import { EnvironmentPanel, DomainSection } from '../../../src/Documents/components/EnvironmentPanel.tsx';

const testNode = {
  title: 'Test Group',
  source: 'test.md',
  passed: 1,
  total: 2,
  tests: [
    { title: 'pass case', input: 'a', expected: 'b', status: 'pass', note: '' },
    { title: 'fail case', input: 'c', expected: 'd', status: 'fail', note: '' },
  ],
  children: [],
};

const envDoc = {
  name: 'UI ENV',
  file: '_ENV/UI ENV.md',
  markdown: '## intro\n\nintro text',
  parts: {
    intro: 'intro text',
    composition: 'UI ENV composition',
    preTests: '',
    phases: [],
    domains: [
      {
        name: 'Documents',
        intro: 'Documents intro',
        interfaces: [],
        documents: [],
        fields: [],
      },
    ],
  },
  types: {},
};

test('TestsTree opens matching directory and reveals first test when testId is undefined', () => {
  const focus = { envName: 'UI ENV', domain: 'Documents', rev: 1 };
  const html = renderToStaticMarkup(
    React.createElement(TestsTree, {
      node: testNode,
      focus: focus,
      onNavigate: () => {},
    })
  );
  // Directory should be open
  assert.ok(html.includes('open'), 'directory details should be open');
  // First test should be expanded: its opening <details> tag must have open attribute
  assert.match(html, /<details open="" class="review-test-case">.*?pass case/s, 'first test should be open when testId is undefined');
  // Second test should be closed: its opening <details> tag must NOT have open attribute
  assert.match(html, /<details class="review-test-case">.*?fail case/s, 'second test should be closed when testId is undefined');
});

test('TestsTree with empty string testId shows directory open but no test expanded', () => {
  const focus = { envName: 'UI ENV', domain: 'Documents', testId: '', rev: 1 };
  const html = renderToStaticMarkup(
    React.createElement(TestsTree, {
      node: testNode,
      focus: focus,
      onNavigate: () => {},
    })
  );
  // Directory should be open
  assert.ok(html.includes('open'), 'directory details should be open');
  // Both tests should be closed: opening <details> tags must NOT have open attribute
  assert.match(html, /<details class="review-test-case">.*?pass case/s, 'first test should be closed when testId is empty string');
  assert.match(html, /<details class="review-test-case">.*?fail case/s, 'second test should be closed when testId is empty string');
});

test('PhaseTestsTable renders pass/fail/pending status classes', () => {
  const phases = [{
    title: 'phase',
    rows: [
      { title: 'pass case', in: 'a', out: 'b', note: '', status: 'pass' },
      { title: 'fail case', in: 'c', out: 'd', note: '', status: 'fail' },
      { title: 'pending case', in: 'e', out: 'f', note: '', status: 'pending' },
    ],
  }];
  const html = renderToStaticMarkup(
    React.createElement(PhaseTestsTable, { phases: phases })
  );
  assert.ok(html.includes('is-pass'), 'pass status should render is-pass class');
  assert.ok(html.includes('is-fail'), 'fail status should render is-fail class');
  assert.ok(html.includes('is-pending'), 'pending status should render is-pending class');
});

test('PhaseTestsTable falls back to legacy pass boolean for status', () => {
  const phases = [{
    title: 'phase',
    rows: [
      { title: 'legacy pass', in: 'a', out: 'b', note: '', pass: true },
      { title: 'legacy not-pass', in: 'c', out: 'd', note: '', pass: false },
    ],
  }];
  const html = renderToStaticMarkup(
    React.createElement(PhaseTestsTable, { phases: phases })
  );
  assert.ok(html.includes('is-pass'), 'legacy pass: true should render is-pass class');
  assert.ok(html.includes('is-pending'), 'legacy pass: false should render is-pending class');
});

test('EnvironmentPanel shows selection prompt when no Environment selected', () => {
  const html = renderToStaticMarkup(
    React.createElement(EnvironmentPanel, {
      environments: [envDoc],
      view: { activeName: 'Missing', sectionId: '', ifaceSig: '', designTab: '' },
      focus: null,
    })
  );
  assert.ok(html.includes('选择 Environment'));
});

test('DomainSection shows empty design prompt when no documents', () => {
  const domain = { name: 'Empty', intro: 'intro', interfaces: [], documents: [] };
  const html = renderToStaticMarkup(
    React.createElement(DomainSection, {
      envName: 'UI ENV',
      domain: domain,
      iface: null,
      activeTab: '',
      designTab: '',
      accentColor: undefined,
      domainSplit: 0.4,
      designSplit: 0.5,
      onDomainSplitChange: () => {},
      onDesignSplitChange: () => {},
      onIfaceChange: () => {},
      onDesignTabChange: () => {},
    })
  );
  assert.ok(html.includes('没有内部设计文档'));
});

test('DomainSection shows interface selection prompt when no Interface selected', () => {
  const domain = {
    name: 'Documents',
    intro: 'intro',
    interfaces: [],
    documents: [
      {
        id: 'docs-surface.md',
        title: '文档表面',
        path: '_UI-ENV/Documents/docs-surface.md',
        markdown: '## intro\n\nintro text',
        reading: { intro: 'intro text', sections: [] },
        implementedInterfaces: [],
        implementationFiles: [],
        implementationSkills: [],
      },
    ],
    fields: [],
  };
  const html = renderToStaticMarkup(
    React.createElement(DomainSection, {
      envName: 'UI ENV',
      domain: domain,
      iface: null,
      activeTab: '',
      designTab: '__document__:docs-surface.md',
      accentColor: undefined,
      domainSplit: 0.4,
      designSplit: 0.5,
      onDomainSplitChange: () => {},
      onDesignSplitChange: () => {},
      onIfaceChange: () => {},
      onDesignTabChange: () => {},
    })
  );
  assert.ok(html.includes('选择上方接口查看伪代码'));
  assert.ok(html.includes('docs-surface'));
});

test('TestsTree onNavigate callback emits FocusInput with testId', () => {
  let capturedFocus = null;
  // With testId '', no test is expanded; clicking a test case summary should emit its test id
  const focus = { envName: 'UI ENV', domain: 'Documents', testId: '', rev: 1 };
  // node.focus must be set for TestsTree to attach the test-case summary onClick
  const callbackNode = { ...testNode, focus: { envName: 'UI ENV', domain: 'Documents' } };
  // Directly invoke TestsTree to get the React element tree (no rendering)
  const tree = TestsTree({
    node: callbackNode,
    focus: focus,
    onNavigate: (f) => { capturedFocus = f; },
  });
  // Walk the element tree to find the test case summary (class review-test-case-title)
  // JSX .map() children appear as nested arrays inside props.children
  function findTestCaseSummary(element) {
    if (!element || typeof element !== 'object') return null;
    // Recurse into arrays (JSX .map() produces nested arrays)
    if (Array.isArray(element)) {
      for (const item of element) {
        const found = findTestCaseSummary(item);
        if (found) return found;
      }
      return null;
    }
    if (element.type === 'summary' && element.props && element.props.className === 'review-test-case-title' && element.props.onClick) {
      return element.props.onClick;
    }
    if (element.props && element.props.children) {
      const found = findTestCaseSummary(element.props.children);
      if (found) return found;
    }
    return null;
  }
  const onClickHandler = findTestCaseSummary(tree);
  assert.ok(onClickHandler, 'TestsTree should render a test case summary with onClick handler');
  // Invoke the handler with a synthetic event
  const syntheticEvent = { preventDefault: () => {} };
  onClickHandler(syntheticEvent);
  // Verify capturedFocus has the correct structure
  assert.ok(capturedFocus, 'onNavigate should be called');
  assert.equal(capturedFocus.envName, 'UI ENV');
  assert.equal(capturedFocus.domain, 'Documents');
  // testId should be the serialized test identity (includes node.focus)
  const expectedTestId = JSON.stringify([callbackNode.source, callbackNode.focus, 'pass case', 'a', 'b']);
  assert.equal(capturedFocus.testId, expectedTestId, 'testId should be the serialized first test identity');
});
