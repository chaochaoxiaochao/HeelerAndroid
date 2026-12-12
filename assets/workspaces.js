"use strict";
function worktreeRows(text) {
  return text
    .split("\0\0")
    .filter(Boolean)
    .map((part) => {
      const fields = new Map(
        part.split("\0").map((line) => {
          const i = line.indexOf(" ");
          return i < 0 ? [line, true] : [line.slice(0, i), line.slice(i + 1)];
        }),
      );
      return {
        cwd: fields.get("worktree"),
        branch: fields.get("branch")?.replace(/^refs\/heads\//, "") || "分离的 HEAD",
        sha: fields.get("HEAD")?.slice(0, 8),
        locked: fields.has("locked"),
        prunable: fields.has("prunable"),
        bare: fields.has("bare"),
      };
    })
    .filter((w) => w.cwd && !w.bare);
}
async function worktrees(p) {
  let list = demo
    ? [
        { cwd: p.cwd, branch: "main", sha: "554d1fa" },
        { cwd: p.cwd + "-review", branch: "review", sha: "1c5f20b" },
      ]
    : worktreeRows(await git(p, "worktree list --porcelain -z"));
  const choose = (w) => {
    let base = { ...p, cwd: w.cwd, workspace: undefined };
    sheet(
      w.branch,
      '<p class="selectable">' +
        esc(w.cwd) +
        "</p>" +
        card(
          cell("folder", "文件", () => files(p.host, w.cwd)) +
            cell("git-branch", "更改与历史", () => changes(base)) +
            cell("terminal", "新建终端", () => newPane(false, base)) +
            cell("sparkles", "新建 Agent", () => newPane(true, base)),
        ) +
        btn("返回工作树", () => worktrees(p), "plain"),
    );
  };
  sheet(
    "工作树",
    card(
      list
        .map((w) =>
          cell(
            "git-branch",
            w.branch + (w.locked ? " · 已锁定" : ""),
            () => (w.prunable ? toast("此工作树的路径已失效") : choose(w)),
            arrow,
            w.sha + " · " + w.cwd,
          ),
        )
        .join(""),
    ) + (!demo ? btn(icon("plus") + " 新建工作树", () => treeForm(p, list[0]?.cwd || p.cwd), "primary") : ""),
  );
}
function treeForm(p, root) {
  sheet(
    "新建工作树",
    field("从 HEAD 创建分支", "branchName", "", "text", "feature/example") +
      field("新目录（绝对路径）", "treePath", root + "-work") +
      btn(
        "继续",
        () => {
          const branch = $("#branchName").value.trim(),
            cwd = $("#treePath").value.trim();
          if (!cwd.startsWith("/") || cwd === root || /[\r\n\0]/.test(cwd)) throw Error("请填写新的绝对路径");
          if (!branch || branch.startsWith("-") || /[\s\0]/.test(branch)) throw Error("请填写有效分支名称");
          question("创建工作树？", p.host.name + "\n" + cwd + "\n新分支 " + branch, "创建", async () => {
            await git(p, "check-ref-format --branch " + quote(branch));
            await git(p, "worktree add -b " + quote(branch) + " -- " + quote(cwd) + " HEAD");
            toast("已创建工作树");
            await worktrees(p);
          });
        },
        "primary",
      ),
  );
}
function previewForm(h) {
  sheet(
    "端口预览",
    '<p class="muted">通过 SSH 查看 ' +
      esc(h.name) +
      " 本机的 HTTP 页面。只读预览，不携带浏览器登录状态，不执行网页脚本。</p>" +
      field("localhost 端口", "previewPort", 3000, "number") +
      field("页面路径", "previewPath", "/") +
      btn(
        "预览",
        async () => {
          let port = Number($("#previewPort").value),
            path = $("#previewPath").value.trim();
          if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^\/(?!\/)[^\s\\]*$/.test(path))
            throw Error("端口或路径不正确");
          if (demo) return toast("请连接自己的主机后预览");
          const raw = await exec(
            h,
            "curl -q -fsS --max-time 12 --max-filesize 2097152 --noproxy '*' --globoff -- " +
              quote("http://127.0.0.1:" + port + path),
          );
          // An inert template parses HTML without loading subresources. Only
          // escaped text is shown in the privileged document.
          const tpl = document.createElement("template");
          tpl.innerHTML = raw;
          tpl.content
            .querySelectorAll("script,style,svg,iframe,object,embed,noscript,template")
            .forEach((n) => n.remove());
          tpl.content.querySelectorAll("h1,h2,h3,h4,section,li,p,br,div,tr").forEach((n) => n.append("\n"));
          const text = tpl.content.textContent.replace(/\n\s*\n/g, "\n\n").trim();
          sheet(
            h.name + " · " + port,
            "<small>静态文本预览，不执行网页脚本</small><pre>" +
              esc(text || "页面没有静态文本。") +
              "</pre>" +
              btn("更改端口", () => previewForm(h), "plain"),
          );
        },
        "primary",
      ),
  );
}
