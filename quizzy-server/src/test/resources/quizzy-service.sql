-- 只在一次性容器中收窄镜像默认授权，使用与生产后端相同的权限运行 Flyway 和接口测试。
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'quizzy_service'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON quizzy.* TO 'quizzy_service'@'%';
