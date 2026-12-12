// express module 불러오기
const express = require('express');
// 라우터 생성
const router = express.Router();
// 라우팅 설정
router.route('/write')
.get((req,res)=>{
   // 로그인 여부 확인
   if( !req.session.userid ) {
      return res.send("<script>location.href='/users/login';</script>");
   }
    res.render('write', {userid: req.session.userid});
})
.post(async(req,res)=>{
   // 로그인 여부 확인
    if( !req.session.userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }
 // post data 얻기
     const {title, content} = req.body;
     let userid = req.session.userid;
     if( !userid || !title || !content ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
     }
     // mysql 모듈 불러오기
     const dbConn = require('../db/dbConnect');
     // 글 등록
     try{
        let sql = `insert into board values(NULL, '${userid}', '${title}', '${content}',0, now(), '')`;
        let [results] = await dbConn.query(sql);
        console.log('글 등록 성공:', results);
        return res.render('write_res', {error:false});
     } catch(err) {
      console.error('쿼리 실행 오류:', err);
      return res.status(400).send('쿼리 실행 오류');
     }
});

// 글 목록
router.route('/list{/*page}') // 선택적 파라메터로 page 받기
.get(async (req, res)=> {
   // 로그인 여부 확인
    if( !req.session.userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }
   let page = req.params.page || 0; // 페이지 받기

    // 검색 및 정렬 조건 저장
   if( req.query.apply == '1' ) {
      req.session.field = req.query.field || 'title';
      req.session.keyword = req.query.keyword || '';
      req.session.sort = req.query.sort || 'new';
      req.session.scope = req.query.scope || 'all';
   }

   // 검색 및 정렬 조건 얻기
   let field = req.session.field || 'title';
   let keyword = req.session.keyword || '';
   let sort = req.session.sort || 'new';
   let scope = req.session.scope || 'all';

   if( typeof keyword !== 'string' ) {
    keyword = '';
   }

   // 변수 설정
   let totalCount = 0;  // 전체 글의 수
   let pageCount = 5;   // 페이지 당 글의 수
   let totalPage = 0;   // 전체 페이지 수
   let offset = 0;      // 페이지의 시작 글 위치
   // db 연결
   let dbConn = require('../db/dbConnect');
   try{
      // 전체 글의 수 조회
      let sql = 'select count(*) as cnt from board';
      let [results] = await dbConn.query(sql);
      totalCount = results[0].cnt;
      totalPage = Math.ceil(totalCount/pageCount);
      if( page >= totalPage ) page = totalPage-1;
      if ( page < 0 ) page = 0;
      offset = page * pageCount;
   } catch(err) {
      console.error('전체 글수 조회 오류:', err);
      return res.status(400).send('전체 글수 조회 오류');
   }
  
   // 페이지 글 목록 조회
   try{
      // 정렬 기준 설정
      let order = 'idx desc';

      if( sort == 'old' ) {
         order = 'idx asc';
      }
      else if( sort == 'hit' ) {
         order = 'hit desc, idx desc';
      }

      let resultCount = totalCount;
      let rows;

      // 검색 또는 내가 작성한 글 조회
      if( keyword != '' || scope == 'mine' ) {

         let sql = `select * from board order by ${order}`;
         let [results] = await dbConn.query(sql);

         let searchRows = [];

         for(let i = 0; i < results.length; i++) {
            let row = results[i];

            // 내가 작성한 글 확인
            if( scope == 'mine' && row.userid != req.session.userid ) {
               continue;
            }

            // 검색 대상 설정
            let text = row.title;

            if( field == 'content' ) {
               text = row.content;
            }
            else if( field == 'userid' ) {
               text = row.userid;
            }

            // 검색어가 포함된 게시글 저장
            if( keyword == '' || text.includes(keyword) ) {
                searchRows[searchRows.length] = row;
            }
         }

         // 검색 결과의 페이지 계산
         resultCount = searchRows.length;
         totalPage = Math.ceil(resultCount/pageCount);

         if( page >= totalPage ) page = totalPage-1;
         if( page < 0 ) page = 0;

         offset = page * pageCount;

         rows = [];

         for(let i = offset; i < offset+pageCount && i < resultCount; i++) {
            rows[rows.length] = searchRows[i];
         }
      }
      else {
         // 전체 게시글 조회
         let sql = `select idx, userid, title, reg_date, hit from board order by ${order} limit ${offset}, ${pageCount}`;
         let [results] = await dbConn.query(sql);
         rows = results;
      }

      return res.render('list', {
         rows: rows,
         page: page,
         totalPage: totalPage,
         name: req.session.name,
         totalCount: totalCount,
         resultCount: resultCount,
         field: field,
         keyword: keyword,
         sort: sort,
         scope: scope
      });
   }

   catch(err) {
      console.error(`${page} 페이지 글 목록 조회 오류:`, err);
      return res.status(400).send('게시물 목록 조회 오류');
   }
});
// 글 보기
router.route('/view/:idx/:page')
.get(async (req, res)=> {
   // 로그인 여부 확인
    if( !req.session.userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }
   let idx = req.params.idx;
   let page = req.params.page;
   // db 연결
   let dbConn = require('../db/dbConnect');
   
   function nl2br(str){
      if( typeof str !== 'string' ) return str;
      return str.replace(/\n/g, '<br>');
   }

   try {
      let sql = `select * from board where idx = ${idx}`;
      let [rows] = await dbConn.query(sql);
      if( rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다');

      if( rows[0].userid != req.session.userid ) {
         let sql = `update board set hit = hit + 1 where idx = ${idx}`;
         await dbConn.query(sql);
         rows[0].hit = rows[0].hit + 1;
      }

      //rows[0].content = nl2br(rows[0].content);
      return res.render('view', { row: rows[0], page: page, userid: req.session.userid });
   } catch(err) {
      console.error(`${idx} 글번호 조회 오류:`, err);
      return res.status(400).send('글 조회 오류');
   }
});

// 글 수정
router.route('/edit/:idx')
.get(async (req, res)=> {
   // 로그인 여부 확인
   if( !req.session.userid ) {
      return res.send("<script>location.href='/users/login';</script>");
   }
    let idx = req.params.idx;
   // db 연결
   let dbConn = require('../db/dbConnect');
   
   try {
      let sql = `select * from board where idx = ${idx}`;
      let [rows] = await dbConn.query(sql);
      if( rows.length == 0 ) return res.status(400).send('글이 존재하지 않습니다');

      if( rows[0].userid != req.session.userid ) {
         return res.status(400).send('작성자만 수정할 수 있습니다.');
      }

      return res.render('edit', { row: rows[0] });
   } catch(err) {
      console.error(`${idx} 글번호 조회 오류:`, err);
      return res.status(400).send('글 조회 오류');
   }
})
.post(async (req, res)=> {
   // 로그인 여부 확인
   if( !req.session.userid ) {
      return res.send("<script>location.href='/users/login';</script>");
   }
   // 글 번호 파라메터
   let idx = req.params.idx;
// post data 얻기
     const {title, content} = req.body;
     let userid = req.session.userid;
     if( !userid || !title || !content ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
     }
     // mysql 모듈 불러오기
     const dbConn = require('../db/dbConnect');
     // 글 수정
     try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);

        if( rows.length == 0 ) {
         return res.status(400).send('글이 존재하지 않습니다');
        }

        if( rows[0].userid != userid ) {
         return res.status(400).send('작성자만 수정할 수 있습니다.');
        }

        sql = `update board set title='${title}', content='${content}' where idx = ${idx} and userid='${userid}'`;
        let [results] = await dbConn.query(sql);
        return res.render('edit_res', {error:false});
        
      } catch(err) {
      console.error('업데이트 쿼리 실행 오류:', err);
      return res.render('edit_res', {error:true});
     }
});
// 글 삭제
 router.route('/del/:idx')
 .get(async (req, res)=> {
   // 로그인 여부 확인
   if( !req.session.userid ) {
      return res.send("<script>location.href='/users/login';</script>");
   }
   let idx = req.params.idx;
   let dbConn = require('../db/dbConnect');

   try {
      let sql = `select * from board where idx = ${idx}`;
      let [rows] = await dbConn.query(sql);

      if( rows.length == 0 ) {
         return res.status(400).send('글이 존재하지 않습니다');
      }

      if( rows[0].userid != req.session.userid ) {
         return res.status(400).send('작성자만 삭제할 수 있습니다.');
      }

      return res.render('del');

   } catch(err) {
      console.error('글 조회 오류:', err);
      return res.status(400).send('글 조회 오류');
   }
})
 .post(async (req, res)=> {
   // 로그인 여부 확인
   if( !req.session.userid ) {
      return res.send("<script>location.href='/users/login';</script>");
   }
   let idx = req.params.idx;
   let userid = req.session.userid;

     // mysql 모듈 불러오기
     const dbConn = require('../db/dbConnect');
     // 글 삭제
     try{
        let sql = `select * from board where idx = ${idx}`;
        let [rows] = await dbConn.query(sql);

        if( rows.length == 0 ) {
         return res.status(400).send('글이 존재하지 않습니다');
        }

        if( rows[0].userid != userid ) {
         return res.status(400).send('작성자만 삭제할 수 있습니다.');
        }
        sql = `delete from board where idx = ${idx} and userid='${userid}'`;
        let [results] = await dbConn.query(sql);
        return res.render('del_res', {error:false});

     } catch(err) {
      console.error('업데이트 쿼리 실행 오류:', err);
      return res.render('del_res', {error:true});
     }
 });

module.exports = router;