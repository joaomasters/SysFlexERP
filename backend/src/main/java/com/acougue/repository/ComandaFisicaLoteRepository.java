package com.acougue.repository;

import com.acougue.entity.ComandaFisicaLote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ComandaFisicaLoteRepository extends JpaRepository<ComandaFisicaLote, Long> {

    List<ComandaFisicaLote> findAllByOrderByIdDesc();
}
